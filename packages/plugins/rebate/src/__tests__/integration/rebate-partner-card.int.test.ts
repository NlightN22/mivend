import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebatePartnerCardService } from '../../rebate-partner-card.service';
import { RebateFactPort } from '../../rebate-fact-source';
import { RebateReadService } from '../../rebate-read.service';

// Real Postgres: the partner card read (counters, latest slice, confirmed sums, programs) and the program check.
const { schema, extra } = testSchemaOptions('rebate_partner_card');
const ctx = {} as never;
const P1 = '20000000-0000-4000-8000-000000000001';
const P2 = '20000000-0000-4000-8000-000000000002';
const A1 = '10000000-0000-4000-8000-000000000001';
const A2 = '10000000-0000-4000-8000-000000000002';
const JOINED = '40000000-0000-4000-8000-000000000001';
const OPEN = '40000000-0000-4000-8000-000000000002';
const OVER = '40000000-0000-4000-8000-000000000003';
const TEMPLATE = '30000000-0000-4000-8000-000000000001';
const SCOPE = '60000000-0000-4000-8000-000000000001';

let db: DataSource;
let service: RebatePartnerCardService;
let verdict: 'matched' | 'not_matched' | 'unknown' = 'matched';
let turnoverCalls = 0;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await db.query(
        `CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_recipient_change (uuid uuid, "agreementUuid" uuid, status varchar)`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar, version int, "partnerUuid" uuid,
        "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar, "periodFrom" date, "periodTo" date,
        "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint, "goalPartnerCommitmentUuid" uuid, "goalSnapshotAmount" bigint,
        "goalAmount" bigint, "publishedToClient" boolean default false)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, "agreementUuid" uuid, "agreementVersion" int, kind varchar, "sliceTo" date,
        "factBase" bigint, "factDataDate" timestamp, "programUuid" uuid, "amountAccrued" bigint)`);
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid default gen_random_uuid(), number varchar,
        "agreementUuid" uuid, "programUuid" uuid, "periodFrom" date, "periodTo" date, "factBase" bigint, "ratePercent" numeric(9,4),
        "settledBefore" bigint, amount bigint, "adjustmentAmount" bigint default 0, status varchar default 'created', "erpTransferStatus" varchar)`);
    await db.query(`CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, "settlementInterval" varchar, id serial primary key, uuid uuid, number varchar, status varchar, "templateUuid" uuid,
        currency varchar, "periodFrom" date, "periodTo" date, scale jsonb, "limitPerParticipant" bigint, "goalAmount" bigint, "goalKind" varchar default 'threshold')`);
    await db.query(`CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid default gen_random_uuid(), "programUuid" uuid, "partnerUuid" uuid,
        "goalAmount" bigint, "joinedAt" timestamp default now(), status varchar default 'joined', "exitedOn" date)`);
    await db.query(
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, definition jsonb)`,
    );
    await db.query(
        `CREATE TABLE applicability_scope (id serial primary key, uuid uuid, "ownerType" varchar, "ownerUuid" uuid, purpose varchar, "subjectType" varchar, version int default 1)`,
    );
    const connection = createTestConnection(db);
    const facts = {
        turnover: async () => {
            turnoverCalls += 1;
            return { amount: 600, dataDate: new Date('2027-02-01T00:00:00Z') };
        },
    };
    const scopes = { evaluatePartner: async () => verdict };
    service = new RebatePartnerCardService(
        connection,
        new RebateReadService(connection, new RebateFactPort()),
        facts as never,
        scopes as never,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    verdict = 'matched';
    turnoverCalls = 0;
    await db.query(
        `TRUNCATE partner, rebate_agreement, rebate_accrual_slice, rebate_settlement, rebate_program,
         rebate_program_participation, rebate_template, applicability_scope RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid, name) VALUES ($1, 'Partner A'), ($2, 'Partner B')`, [
        P1,
        P2,
    ]);
    const scale = JSON.stringify([
        { threshold: 100, ratePercent: 2 },
        { threshold: 1000, ratePercent: 3 },
    ]);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, version, "partnerUuid", "templateUuid", "templateVersion", currency, status,
            "periodFrom", "periodTo", "settlementInterval", metric, scale)
         VALUES ($1, '1001', 1, $3, $4, 1, 'RUB', 'active', '2027-01-01', '2027-12-31', 'quarter', 'turnover', $5),
                ($2, '1002', 1, $3, $4, 1, 'RUB', 'draft', '2028-01-01', '2028-12-31', 'quarter', 'turnover', $5)`,
        [A1, A2, P1, TEMPLATE, scale],
    );
    await db.query(
        `INSERT INTO rebate_accrual_slice ("agreementUuid", "agreementVersion", kind, "sliceTo", "factBase", "factDataDate")
         VALUES ($1, 1, 'accrual', '2027-01-31', 800, now()), ($1, 1, 'reversal', '2027-02-28', 500, now()),
                ($1, 0, 'accrual', '2027-12-31', 999, now())`,
        [A1],
    );
    await db.query(
        `INSERT INTO rebate_settlement (number, "agreementUuid", "periodFrom", "periodTo", "factBase", "ratePercent", "settledBefore", amount, "erpTransferStatus")
         VALUES ('9001', $1, '2027-01-01', '2027-03-31', 500, 2, 0, 10, 'not_sent'),
                ('9002', $1, '2027-04-01', '2027-06-30', 500, 2, 10, 7, 'rejected')`,
        [A1],
    );
    await db.query(`INSERT INTO rebate_template (uuid, definition) VALUES ($1, $2)`, [
        TEMPLATE,
        JSON.stringify({ joiningModes: ['manager'] }),
    ]);
    await db.query(
        `INSERT INTO rebate_program (uuid, number, status, "templateUuid", currency, "periodFrom", "periodTo", scale)
         VALUES ($1, '2001', 'active', $4, 'RUB', '2027-01-01', '2099-12-31', $5),
                ($2, '2002', 'active', $4, 'RUB', '2027-01-01', '2099-12-31', $5),
                ($3, '2003', 'active', $4, 'RUB', '2000-01-01', '2000-12-31', $5)`,
        [JOINED, OPEN, OVER, TEMPLATE, scale],
    );
    await db.query(
        `INSERT INTO rebate_program_participation ("programUuid", "partnerUuid") VALUES ($1, $2)`,
        [JOINED, P1],
    );
});

describe('RebatePartnerCardService on real Postgres', () => {
    it('counts, takes the latest slice of the current version, a reversal included, and sums the settlements the ERP did not refuse', async () => {
        const card = await service.card(ctx, P1);
        expect(card).toMatchObject({
            activeAgreementCount: 1,
            programCount: 1,
            availableProgramCount: 1,
        });
        expect(card.agreements).toMatchObject([
            { agreement: { number: '1002' }, progress: null, confirmedAmount: 0 },
            {
                agreement: { number: '1001' },
                progress: { factBase: 500, ratePercent: 2, missingToNext: 500 },
                forecastAmount: 10,
                confirmedAmount: 10,
            },
        ]);
        expect(card.programs).toMatchObject([
            { number: '2001', progress: { factBase: 600, ratePercent: 2 } },
        ]);
        expect(card.availablePrograms).toMatchObject([{ number: '2002' }]);
        expect(card.settlements).toMatchObject([
            {
                settlement: { number: '9002' },
                sourceKind: 'agreement',
                sourceUuid: A1,
                sourceNumber: '1001',
                currency: 'RUB',
            },
            { settlement: { number: '9001' } },
        ]);
        expect(turnoverCalls).toBe(1);
    });

    it('forecasts a progressive agreement by parts, not turnover times the reached rate', async () => {
        await db.query(
            `UPDATE rebate_agreement SET "scaleMethod" = 'progressive' WHERE uuid = $1`,
            [A1],
        );
        const card = await service.card(ctx, P1);
        expect(card).toMatchObject({ agreements: [{}, { forecastAmount: 8 }] });
    });

    it('never mixes in the documents of another partner', async () => {
        const card = await service.card(ctx, P2);
        expect(card).toMatchObject({
            activeAgreementCount: 0,
            programCount: 0,
            availableProgramCount: 2,
            agreements: [],
            programs: [],
            settlements: [],
        });
    });

    it('lists a program settlement only for the partner of the participation', async () => {
        await db.query(
            `INSERT INTO rebate_settlement (number, "agreementUuid", "programUuid", "periodFrom", "periodTo", "factBase",
                "ratePercent", "settledBefore", amount, "erpTransferStatus")
             SELECT '9003', uuid, "programUuid", '2027-07-01', '2027-09-30', 500, 2, 0, 10, 'not_sent'
               FROM rebate_program_participation`,
        );
        const card = await service.card(ctx, P1);
        expect(card.settlements).toMatchObject([
            {
                settlement: { number: '9003' },
                sourceKind: 'program',
                sourceUuid: JOINED,
                sourceNumber: '2001',
                currency: 'RUB',
            },
            { settlement: { number: '9002' } },
            { settlement: { number: '9001' } },
        ]);
        expect(card.agreements).toMatchObject([{ confirmedAmount: 0 }, { confirmedAmount: 10 }]);
        expect((await service.card(ctx, P2)).settlements).toEqual([]);
    });

    it('judges a growth participation against its own fixed base, never as whole turnover', async () => {
        await db.query(
            `UPDATE rebate_program SET growth = '{}', "settlementInterval" = 'quarter' WHERE uuid = $1`,
            [JOINED],
        );
        const bases: string[] = [];
        const growing = new RebatePartnerCardService(
            createTestConnection(db),
            new RebateReadService(createTestConnection(db), new RebateFactPort()),
            { turnover: async () => ({ amount: 600, dataDate: new Date() }) } as never,
            { evaluatePartner: async () => verdict } as never,
            {
                stored: async (_ctx: unknown, uuid: string) => {
                    bases.push(uuid);
                    return {
                        base: 500,
                        effective: 500,
                        baseFrom: '2026-01-01',
                        baseTo: '2026-03-31',
                        basePeriod: 'year-ago',
                    };
                },
            } as never,
        );
        const card = (await growing.card(ctx, P1)) as {
            programs: Array<{ programUuid: string; progress: { growth: unknown } }>;
        };
        const [participation] = await db.query(`SELECT uuid FROM rebate_program_participation`);
        expect(bases).toContain(participation.uuid);
        expect(card.programs.find(p => p.programUuid === JOINED)?.progress.growth).toMatchObject({
            state: 'fixed',
            growthPercent: 20,
        });
    });

    it('checks a partner against the program scope', async () => {
        expect(await service.check(ctx, OPEN, P1)).toBe('scope_missing');
        await db.query(
            `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose, "subjectType") VALUES ($1, 'rebate-program', $2, 'main', 'partner')`,
            [SCOPE, OPEN],
        );
        expect(await service.check(ctx, OPEN, P1)).toBe('matched');
        verdict = 'not_matched';
        expect(await service.check(ctx, OPEN, P1)).toBe('not_matched');
        expect(await service.check(ctx, OVER, P1)).toBe('not_open');
    });
});
