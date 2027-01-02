import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateClientProgramReadService } from '../../rebate-client-program-read.service';
import type { RebateFactPort } from '../../rebate-fact-source';
import { RebateProgramReadService } from '../../rebate-program-read.service';
import { RebateScopePort } from '../../rebate-scope-port';

// Real Postgres: a customer sees only the running programs its own partner has joined.
const { schema, extra } = testSchemaOptions('rebate_client_program');
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const OWN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
// The pace forecast reads today's date: pin it so the fixed data date and the amounts hold on every day.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
const DAY_MS = 86_400_000;
const day = (offset: number): string =>
    new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
const SCALE = JSON.stringify([
    { threshold: 100_000, ratePercent: 2 },
    { threshold: 500_000, ratePercent: 4 },
]);

let db: DataSource;
let service: RebateClientProgramReadService;
let userId: number | null;
let known: boolean;
let verdict: 'matched' | 'not_matched' | 'unknown';
let asked: string[];
const ctx = (): never => ({ activeUserId: userId }) as never;

const program = (
    uuid: string,
    status: string,
    from: string,
    to: string,
    interval = 'end',
): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_program (uuid, number, status, currency, "periodFrom", "periodTo", "settlementInterval", scale, "publishedToClient")
         VALUES ($1::text::uuid, $1::text, $2, 'RUB', $3, $4, $5, $6, true)`,
        [uuid, status, from, to, interval, SCALE],
    );
const join = (programUuid: string, partnerUuid: string, status = 'joined'): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_program_participation (uuid, "programUuid", "partnerUuid", "goalAmount", status, "publishedToClient") VALUES (gen_random_uuid(), $1, $2, 1000000, $3, true)`,
        [programUuid, partnerUuid, status],
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE customer (id serial primary key, "userId" int, "customFieldsCounterpartyid" varchar, "deletedAt" timestamp)`,
    );
    await db.query(`CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, id serial primary key, uuid uuid, number varchar, status varchar, currency varchar,
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, assortment jsonb, scale jsonb, "publishedToClient" boolean default false,
        "limitPerParticipant" bigint, "limitProgram" bigint, version int default 1, "requiresAcceptance" boolean default false, "templateUuid" uuid, "goalKind" varchar default 'threshold', "goalAmount" bigint)`);
    await db.query(`CREATE TABLE rebate_template (uuid uuid, definition jsonb)`);
    await db.query(
        `CREATE TABLE applicability_scope (uuid uuid, "ownerType" varchar, "ownerUuid" uuid, purpose varchar, "subjectType" varchar, version int default 1)`,
    );
    await db.query(`CREATE TABLE rebate_program_acceptance (id serial primary key, uuid uuid, number varchar, "programUuid" uuid, "termsVersion" int, "partnerUuid" uuid,
        channel varchar, "acceptedByCustomerId" int, "acceptedByUserId" int, "acceptedByName" varchar, "acceptedAt" timestamp, note varchar,
        UNIQUE ("programUuid", "partnerUuid", "termsVersion"))`);
    await db.query(`CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "programUuid" uuid, "partnerUuid" uuid,
        "goalAmount" bigint, status varchar default 'joined', "exitedOn" date, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`);
    await db.query(
        `CREATE TABLE rebate_accrual_slice ("agreementUuid" uuid, "programUuid" uuid, "amountAccrued" bigint)`,
    );
    await db.query(
        `CREATE TABLE rebate_settlement (uuid uuid, number varchar, "periodFrom" date, "periodTo" date, "agreementUuid" uuid, "programUuid" uuid, amount bigint,
            "adjustmentAmount" bigint default 0, status varchar default 'confirmed', kind varchar default 'regular', "erpTransferStatus" varchar)`,
    );
    const facts = {
        turnover: async (_: unknown, partnerUuid: string) => {
            asked.push(partnerUuid);
            return known ? { amount: 120_000, dataDate: new Date('2027-06-01T00:00:00Z') } : null;
        },
        boughtItems: async (_: unknown, partnerUuid: string, ...rest: unknown[]) => {
            asked.push(partnerUuid);
            return known ? (rest[2] as unknown[]).map((_item, i) => i === 0) : null;
        },
    } as unknown as RebateFactPort;
    const connection = createTestConnection(db);
    const scopes = new RebateScopePort();
    scopes.register({
        evaluatePartner: async () => verdict,
        countPartners: async () => null,
    });
    service = new RebateClientProgramReadService(
        connection,
        new RebateProgramReadService(connection, facts),
        scopes,
    );
});

afterAll(async () => {
    vi.useRealTimers();
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE partner, partner_counterparty, customer, rebate_program, rebate_program_participation, rebate_program_acceptance, rebate_settlement, rebate_template, applicability_scope RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid) VALUES ($1), ($2)`, [P1, P2]);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo") VALUES (1, 10, '2020-01-01', NULL), (2, 20, '2020-01-01', NULL), (2, 21, '2020-01-01', '2020-06-01'), (2, 22, current_date + 30, NULL)`,
    );
    await db.query(
        `INSERT INTO customer ("userId", "customFieldsCounterpartyid") VALUES (100, '10'), (200, '20'), (300, '99'), (400, '22'), (500, '21')`,
    );
    await program(OWN, 'active', day(-10), day(100));
    await program(OTHER, 'active', day(-10), day(100));
    await join(OWN, P1);
    await join(OTHER, P2);
    userId = 100;
    known = true;
    verdict = 'matched';
    asked = [];
});

describe('RebateClientProgramReadService on real Postgres', () => {
    it('asks for the acceptance of the current terms version until it is accepted, and again after the version rises', async () => {
        await db.query(`UPDATE rebate_program SET "requiresAcceptance" = true WHERE uuid = $1`, [
            OWN,
        ]);
        const state = async (): Promise<unknown> => {
            const [row] = await service.list(ctx());
            return [
                row.requiresAcceptance,
                row.termsVersion,
                row.acceptedTermsVersion,
                row.needsAcceptance,
            ];
        };
        expect(await state()).toEqual([true, 1, null, true]);
        await db.query(
            `INSERT INTO rebate_program_acceptance ("programUuid", "partnerUuid", "termsVersion") VALUES ($1, $2, 1)`,
            [OWN, P1],
        );
        expect(await state()).toEqual([true, 1, 1, false]);
        await db.query(`UPDATE rebate_program SET version = 2 WHERE uuid = $1`, [OWN]);
        expect(await state()).toEqual([true, 2, 1, true]);
    });

    it('never counts the acceptance of another partner', async () => {
        await db.query(`UPDATE rebate_program SET "requiresAcceptance" = true`);
        await db.query(
            `INSERT INTO rebate_program_acceptance ("programUuid", "partnerUuid", "termsVersion") VALUES ($1, $2, 1)`,
            [OWN, P2],
        );
        const [row] = await service.list(ctx());
        expect([row.acceptedTermsVersion, row.needsAcceptance]).toEqual([null, true]);
    });

    it('gives the progress of the own participation only, without program terms or budget', async () => {
        const [row, ...rest] = await service.list(ctx());
        expect(rest).toEqual([]);
        expect(row).toEqual({
            uuid: OWN,
            number: OWN,
            status: 'active',
            currency: 'RUB',
            periodFrom: day(-10),
            periodTo: day(100),
            settlementInterval: 'end',
            goalAmount: 1_000_000,
            limitAmount: null,
            started: true,
            deadline: day(100),
            assortment: null,
            growth: null,
            requiresAcceptance: false,
            termsVersion: 1,
            acceptedTermsVersion: null,
            needsAcceptance: false,
            metric: null,
            scale: JSON.parse(SCALE),
            participation: 'joined',
            exitedOn: null,
            canRejoin: false,
            rejoinFrom: null,
            reapplyAfter: null,
            settlements: [],
            progress: {
                ratePercent: 2,
                factAmount: 120_000,
                currentStep: 0,
                nextStep: 1,
                nextRatePercent: 4,
                missingToNext: 380_000,
                goalPercent: 12,
                volumeKg: null,
                unweighedAmount: null,
                dataDate: new Date('2027-06-01T00:00:00Z'),
                assortment: null,
                growth: null,
            },
        });
        expect(asked).toEqual([P1]);
    });

    it('shows the cap of the participant when set, never the budget of the program', async () => {
        await db.query(
            `UPDATE rebate_program SET "limitPerParticipant" = 250000, "limitProgram" = 9000000 WHERE uuid = $1::text::uuid`,
            [OWN],
        );
        const [row] = await service.list(ctx());
        expect(row).toMatchObject({ limitAmount: 250_000 });
        expect(JSON.stringify(row)).not.toContain('9000000');
    });

    it('shows nothing of an internal program or participation, and reads no fact for it', async () => {
        for (const [program_, participation] of [
            [false, true],
            [true, false],
            [false, false],
        ]) {
            await db.query(`UPDATE rebate_program SET "publishedToClient" = $1`, [program_]);
            await db.query(`UPDATE rebate_program_participation SET "publishedToClient" = $1`, [
                participation,
            ]);
            expect(await service.list(ctx())).toEqual([]);
        }
        expect(asked).toEqual([]);
    });

    it('shows nothing and reads no fact without a partner link valid today', async () => {
        for (const id of [null, 999, 300, 400, 500]) {
            userId = id;
            expect(await service.list(ctx())).toEqual([]);
        }
        expect(asked).toEqual([]);
    });

    it('hides programs that are not published yet or ended over a year ago', async () => {
        await db.query(`TRUNCATE rebate_program, rebate_program_participation`);
        const hidden: Array<[string, string]> = [
            ['draft', day(100)],
            ['approval', day(100)],
            ['ended', day(-400)],
        ];
        for (const [i, [status, to]] of hidden.entries()) {
            const uuid = `cccccccc-cccc-4ccc-8ccc-00000000000${i}`;
            await program(uuid, status, day(-500), to);
            await join(uuid, P1);
        }
        expect(await service.list(ctx())).toEqual([]);
    });

    describe('leaving, rejoining and open programmes', () => {
        const scoped = (programUuid: string): Promise<unknown> =>
            db.query(
                `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose, "subjectType") VALUES (gen_random_uuid(), 'rebate-program', $1, 'main', 'partner')`,
                [programUuid],
            );
        const exit = (on: string): Promise<unknown> =>
            db.query(
                `UPDATE rebate_program_participation SET status = 'exited', "exitedOn" = $1 WHERE "partnerUuid" = $2`,
                [on, P1],
            );
        beforeEach(async () => {
            await db.query(
                `INSERT INTO rebate_template VALUES ($1, '{"joiningModes":["manager"]}')`,
                [OWN],
            );
            await db.query(`UPDATE rebate_program SET "templateUuid" = $1`, [OWN]);
            await scoped(OWN);
            await scoped(OTHER);
        });

        it('shows the exit, no progress and the rejoin from the next day', async () => {
            await exit(day(0));
            const [row] = await service.list(ctx());
            expect(row).toMatchObject({
                participation: 'exited',
                exitedOn: day(0),
                progress: null,
                needsAcceptance: false,
                canRejoin: false,
                rejoinFrom: day(1),
            });
            await exit(day(-1));
            expect((await service.list(ctx()))[0]).toMatchObject({ canRejoin: true });
            verdict = 'unknown';
            expect((await service.list(ctx()))[0]).toMatchObject({ canRejoin: false });
        });

        it('keeps a declined application waiting for 24 hours, then offers it again', async () => {
            await db.query(
                `UPDATE rebate_program_participation SET status = 'declined', "previousExitDate" = $2,
                        "updatedAt" = $3 WHERE "partnerUuid" = $1`,
                [P1, day(-1), new Date()],
            );
            const [waiting] = await service.list(ctx());
            expect(waiting).toMatchObject({ canRejoin: false, participation: 'declined' });
            expect(waiting.reapplyAfter).toBeInstanceOf(Date);
            await db.query(`UPDATE rebate_program_participation SET "updatedAt" = $1`, [
                new Date(Date.now() - 72 * 3_600_000),
            ]);
            expect((await service.list(ctx()))[0]).toMatchObject({
                canRejoin: true,
                reapplyAfter: null,
            });
            await db.query(`UPDATE rebate_program_participation SET "previousExitDate" = NULL`);
            expect((await service.list(ctx()))[0]).toMatchObject({ canRejoin: true });
        });

        it('lists the settlements of the own participations only', async () => {
            await db.query(
                `INSERT INTO rebate_settlement (uuid, number, "periodFrom", "periodTo", "agreementUuid", "programUuid", amount)
                 SELECT gen_random_uuid(), "partnerUuid"::text, current_date, current_date, uuid, $1, 500
                   FROM rebate_program_participation`,
                [OWN],
            );
            const [row] = await service.list(ctx());
            expect(row.settlements.map(s => s.number)).toEqual([P1]);
        });

        it('offers a published matching programme without a participation, and nothing internal', async () => {
            const offered = await service.open(ctx());
            expect(offered.map(p => [p.uuid, p.canApply])).toEqual([[OTHER, true]]);
            await db.query(`UPDATE rebate_program SET "goalKind" = 'agreed' WHERE uuid = $1`, [
                OTHER,
            ]);
            expect((await service.open(ctx()))[0].canApply).toBe(false);
            await db.query(`UPDATE rebate_program SET "goalKind" = 'threshold' WHERE uuid = $1`, [
                OTHER,
            ]);
            verdict = 'not_matched';
            expect(await service.open(ctx())).toEqual([]);
            verdict = 'matched';
            await db.query(`UPDATE rebate_program SET "publishedToClient" = false`);
            expect(await service.open(ctx())).toEqual([]);
            userId = 300;
            expect(await service.open(ctx())).toEqual([]);
        });
    });

    it('orders by the nearest deadline and reads no progress before the start', async () => {
        const soon = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
        await program(soon, 'suspended', day(5), day(50));
        await join(soon, P1);
        const rows = await service.list(ctx());
        expect(rows.map(r => r.uuid)).toEqual([soon, OWN]);
        expect(rows[0]).toMatchObject({ started: false, progress: null, deadline: day(50) });
    });

    it('treats an unknown fact as unknown, never zero progress', async () => {
        known = false;
        expect((await service.list(ctx()))[0].progress).toBeNull();
    });

    describe('an assortment program', () => {
        const ASSORTED = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
        const terms = {
            target: 1,
            items: [
                { kind: 'product', erpId: 'p-1', name: 'Item one' },
                { kind: 'brand', erpId: 'b-1', name: 'Brand' },
            ],
        };
        beforeEach(async () => {
            await db.query(`TRUNCATE rebate_program, rebate_program_participation`);
            await program(ASSORTED, 'active', day(-10), day(100));
            await db.query(
                `UPDATE rebate_program SET metric = 'assortment', assortment = $1, scale = $2`,
                [JSON.stringify(terms), JSON.stringify([{ threshold: 0, ratePercent: 3 }])],
            );
            await join(ASSORTED, P1);
        });

        it('shows its own item count and the missing items, no ERP ids', async () => {
            const [row] = await service.list(ctx());
            expect(row.assortment).toEqual(terms);
            expect(row.progress).toMatchObject({
                ratePercent: 3,
                assortment: { bought: 1, target: 1, total: 2, met: true },
            });
            expect(row.progress?.assortment?.missing.map(i => i.name)).toEqual(['Brand']);
        });

        it('needs the program and the participation published, and reads no fact otherwise', async () => {
            for (const table of ['rebate_program', 'rebate_program_participation']) {
                await db.query(`UPDATE ${table} SET "publishedToClient" = false`);
                expect(await service.list(ctx())).toEqual([]);
                await db.query(`UPDATE ${table} SET "publishedToClient" = true`);
            }
            expect(asked).toEqual([]);
        });
    });
});
