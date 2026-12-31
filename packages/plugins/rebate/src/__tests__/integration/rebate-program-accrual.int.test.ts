import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateAccrualRunService } from '../../rebate-accrual-run.service';
import { RebateAccrualService } from '../../rebate-accrual.service';
import type { RebateFactPort, RebateTurnover } from '../../rebate-fact-source';
import { RebateSettlementOutboundService } from '../../rebate-settlement-outbound.service';
import { RebateRecoveryService } from '../../rebate-recovery.service';
import { RebateSettlementLinesService } from '../../rebate-settlement-lines.service';
import { RebateSettlementService } from '../../rebate-settlement.service';
import { createSettlementTables, FakeSalesLines, sale } from './settlement-lines-support';

// Real Postgres: accrual and settlement of program participations, both limits and the shared budget under parallel writers.
const { schema, extra } = testSchemaOptions('rebate_program_accrual');
const ctx = {} as never;
const PROGRAM = '77777777-7777-4777-8777-777777777777';
const uuidOf = (prefix: string, n: number): string =>
    `${prefix.repeat(8)}-0000-4000-8000-00000000000${n}`;
const participation = (n: number): string => uuidOf('a', n);
const partner = (n: number): string => uuidOf('b', n);
const PARTICIPANTS = [1, 2, 3, 4];

let db: DataSource;
const source = new FakeSalesLines();
let accrual: RebateAccrualService;
let settlements: RebateSettlementService;
let outbound: RebateSettlementOutboundService;
let runner: RebateAccrualRunService;
let amount: number;
// Set when the fact cannot be given: the participant is outside the program scope or it cannot be computed.
let noFact: '' | 'outside' | 'unknown';
let asked: string[];
let counter = 0;

const facts = {
    turnover: async (
        _c: unknown,
        _p: string,
        _cur: string,
        _from: string,
        to: string,
    ): Promise<RebateTurnover | null> => {
        asked.push(to);
        if (noFact) return null;
        return { amount, dataDate: new Date('2027-04-01T00:00:00Z') };
    },
    isOutsideScope: async () => noFact === 'outside',
} as unknown as RebateFactPort;

const accrue = (n: number, day = '2027-02-10'): Promise<string> =>
    accrual.accrueParticipation(ctx, PROGRAM, participation(n), day);
const settle = (n: number, today = '2027-04-05'): Promise<string[]> =>
    settlements.settleParticipationDue(ctx, PROGRAM, participation(n), today);
const total = async (table: string, column: string): Promise<number> =>
    Number((await db.query(`SELECT COALESCE(SUM(${column}), 0)::text AS n FROM ${table}`))[0].n);
const accrued = (): Promise<number> => total('rebate_accrual_slice', '"amountAccrued"');
const paid = (): Promise<number> => total('rebate_settlement', 'amount');
const program = (patch: string): Promise<unknown> => db.query(`UPDATE rebate_program SET ${patch}`);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, currency varchar,
        status varchar, "periodFrom" date, "recipientCounterpartyId" int)`);
    await db.query(`CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, id serial primary key, uuid uuid, number varchar, status varchar, currency varchar,
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, scale jsonb, "limitPerParticipant" bigint,
        "limitProgram" bigint, "budgetPolicy" varchar, version int default 1, "requiresAcceptance" boolean default false)`);
    await db.query(`CREATE TABLE rebate_program_acceptance (id serial primary key, uuid uuid, number varchar, "programUuid" uuid, "termsVersion" int, "partnerUuid" uuid,
        channel varchar, "acceptedByCustomerId" int, "acceptedByUserId" int, "acceptedByName" varchar, "acceptedAt" timestamp, note varchar,
        UNIQUE ("programUuid", "partnerUuid", "termsVersion"))`);
    await db.query(`CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, status varchar default 'joined', id serial primary key, uuid uuid, "programUuid" uuid,
        "programVersion" int, "partnerUuid" uuid, "exitedOn" date, "recipientCounterpartyId" int)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
        "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid,
        unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`);
    await createSettlementTables(db);
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE counterparty (id serial primary key, "erpId" varchar, "mainContractId" varchar)`,
    );
    await db.query(
        `CREATE TABLE contract (id serial primary key, "counterpartyId" varchar, "organizationId" varchar, "erpId" varchar, "isActive" boolean default true, "autoRenewal" boolean default false, "finishedOn" date, "validTo" date, currency varchar, "isCustomerContract" boolean default true, "updatedAt" timestamp default now())`,
    );
    const connection = createTestConnection(db);
    const numbering = { next: async () => `300${String(++counter).padStart(7, '0')}` };
    const eventBus = { publish: async () => undefined };
    accrual = new RebateAccrualService(connection, facts);
    const lines = new RebateSettlementLinesService(connection, source as never);
    settlements = new RebateSettlementService(
        connection,
        numbering as never,
        facts,
        lines,
        new RebateRecoveryService(connection, numbering as never, lines, facts as never),
        eventBus as never,
    );
    outbound = new RebateSettlementOutboundService(connection);
    runner = new RebateAccrualRunService(connection, accrual, settlements, eventBus as never);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_program, rebate_program_acceptance, rebate_program_participation, rebate_accrual_slice, rebate_settlement, rebate_settlement_line, partner RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO rebate_program (uuid, number, status, currency, "periodFrom", "periodTo", "settlementInterval", scale, "budgetPolicy")
         VALUES ($1, '2000000001', 'active', 'RUB', '2027-01-01', '2027-12-31', 'quarter', $2, 'stop')`,
        [PROGRAM, JSON.stringify([{ threshold: 100_000, ratePercent: 2 }])],
    );
    for (const n of PARTICIPANTS) {
        await db.query(
            `INSERT INTO rebate_program_participation (uuid, "programUuid", "programVersion", "partnerUuid") VALUES ($1, $2, 1, $3)`,
            [participation(n), PROGRAM, partner(n)],
        );
    }
    amount = 1_000_000;
    asked = [];
    noFact = '';
    source.docs = ['2027-02-01', '2027-05-01', '2027-08-01', '2027-11-01'].map((d, i) =>
        sale(`s${i}`, d, 'p1', 100_000),
    );
});

describe('Rebate program accrual and settlement on real Postgres', () => {
    it('accrues and settles each participant once, on a repeat run nothing', async () => {
        expect(await runner.run(ctx, '2027-02-10')).toMatchObject({ accrued: 4 });
        expect(await runner.run(ctx, '2027-02-10')).toMatchObject({ unchanged: 4 });
        expect(await runner.settleAll(ctx, '2027-04-05')).toBe(4);
        expect(await runner.settleAll(ctx, '2027-04-05')).toBe(0);
        expect([await accrued(), await paid()]).toEqual([80_000, 80_000]);
    });

    it('books nothing new and reverses nothing for a participant outside the scope', async () => {
        await accrue(1);
        noFact = 'outside';
        expect(await accrue(1, '2027-03-10')).toBe('skipped');
        noFact = 'unknown';
        expect(await accrue(1, '2027-03-10')).toBe('unknown');
        expect(await accrued()).toBe(20_000);
    });

    it('settles what was accrued before the participant left the scope, once and nothing more', async () => {
        await accrue(1);
        noFact = 'unknown';
        expect(await settle(1)).toEqual([]);
        noFact = 'outside';
        expect(await settle(1)).toHaveLength(1);
        expect(await settle(1, '2027-07-05')).toEqual([]);
        expect([await accrued(), await paid()]).toEqual([20_000, 20_000]);
        expect(await settle(2)).toEqual([]);
    });

    it('caps each participant by the participant limit', async () => {
        await program(`"limitPerParticipant" = 5000`);
        await accrue(1);
        await settle(1);
        expect([await accrued(), await paid()]).toEqual([5_000, 5_000]);
    });

    const rejoined = async (): Promise<void> => {
        await db.query(
            `UPDATE rebate_program_participation SET status = 'exited' WHERE uuid = $1`,
            [participation(1)],
        );
        await db.query(
            `INSERT INTO rebate_program_participation (uuid, "programUuid", "programVersion", "partnerUuid") VALUES ($1, $2, 1, $3)`,
            [participation(9), PROGRAM, partner(1)],
        );
    };

    it('gives the partner one limit per program across an exit and a rejoin', async () => {
        await program(`"limitPerParticipant" = 30000`);
        await accrue(1);
        await settle(1);
        await rejoined();
        await accrue(9);
        await settle(9);
        expect([await accrued(), await paid()]).toEqual([30_000, 30_000]);
    });

    it('keeps the one limit when both participations are booked in parallel', async () => {
        await program(`"limitPerParticipant" = 25000`);
        await rejoined();
        await Promise.all([accrue(1), accrue(9)]);
        await Promise.all([settle(1), settle(9)]);
        expect([await accrued(), await paid()]).toEqual([25_000, 25_000]);
    });

    it('never books over the program budget with parallel accruals and settlements', async () => {
        await program(`"limitProgram" = 50000`);
        await Promise.all(PARTICIPANTS.map(n => accrue(n)));
        expect(await accrued()).toBe(50_000);
        await Promise.all(PARTICIPANTS.map(n => settle(n)));
        expect(await paid()).toBe(50_000);
    });

    it('keeps the budget when settlements race without any accrual before them', async () => {
        await program(`"limitProgram" = 30000`);
        await Promise.all(PARTICIPANTS.map(n => settle(n)));
        expect(await paid()).toBe(30_000);
    });

    it('does not release settled budget after a return', async () => {
        await program(`"limitProgram" = 20000`);
        await accrue(1);
        await settle(1);
        amount = 0;
        await accrue(1, '2027-04-10');
        amount = 1_000_000;
        expect(await accrue(2, '2027-04-10')).toBe('unchanged');
    });

    it('shares a short budget in proportion, also when the settlements race', async () => {
        await program(`"limitProgram" = 40000, "budgetPolicy" = 'cut-proportionally'`);
        await Promise.all(PARTICIPANTS.map(n => accrue(n)));
        expect(await accrued()).toBe(80_000);
        await Promise.all(PARTICIPANTS.map(n => settle(n)));
        expect([await paid(), await total('rebate_settlement', 'GREATEST(amount, 0)')]).toEqual([
            40_000, 40_000,
        ]);
        expect(
            await db.query(`SELECT DISTINCT amount::int AS amount FROM rebate_settlement`),
        ).toEqual([{ amount: 10_000 }]);
    });

    it('ignores the budget as a forecast', async () => {
        await program(`"limitProgram" = 1000, "budgetPolicy" = 'forecast-only'`);
        expect(await accrue(1)).toBe('accrued');
        expect(await accrued()).toBe(20_000);
    });

    const accept = (n: number, version = 1): Promise<unknown> =>
        db.query(
            `INSERT INTO rebate_program_acceptance ("programUuid", "partnerUuid", "termsVersion") VALUES ($1, $2, $3)`,
            [PROGRAM, partner(n), version],
        );

    it('books and settles nothing for a participant who has not accepted the terms, and the whole period once it has', async () => {
        await program(`"requiresAcceptance" = true`);
        expect(await runner.run(ctx, '2027-02-10')).toMatchObject({
            accrued: 0,
            skipped: 4,
            termsNotAccepted: 4,
        });
        expect(await settle(1)).toEqual([]);
        expect([await accrued(), await paid(), asked]).toEqual([0, 0, []]);
        await accept(1);
        expect(await accrue(1)).toBe('accrued');
        expect(await accrue(2)).toBe('terms-not-accepted');
        expect(await settle(1)).toHaveLength(1);
        expect(await settle(2)).toEqual([]);
        expect([await accrued(), await paid()]).toEqual([20_000, 20_000]);
    });

    it('reads the acceptances once per program in a run, with the same outcome as the single check', async () => {
        await program(`"requiresAcceptance" = true`);
        await accept(1);
        await accept(3);
        const reads = vi.spyOn(db, 'query');
        const result = await runner.run(ctx, '2027-02-10');
        const gateReads = reads.mock.calls.filter(([sql]) =>
            String(sql).includes('rebate_program_acceptance'),
        );
        reads.mockRestore();
        expect(result).toMatchObject({ accrued: 2, skipped: 2, termsNotAccepted: 2 });
        expect(gateReads).toHaveLength(1);
        expect(await accrue(2)).toBe('terms-not-accepted');
        expect(await accrue(3)).toBe('unchanged');
    });

    it('asks for the acceptance again when the terms version rises, and an old acceptance does not count', async () => {
        await program(`"requiresAcceptance" = true`);
        await accept(1);
        expect(await accrue(1)).toBe('accrued');
        await program(`version = 2`);
        expect(await accrue(1, '2027-03-10')).toBe('terms-not-accepted');
        await accept(1, 2);
        expect(await accrue(1, '2027-03-10')).toBe('unchanged');
    });

    it('does not gate a program that does not ask for acceptance, nor anything for an acceptance of another partner', async () => {
        await accept(2);
        expect(await accrue(1)).toBe('accrued');
        await program(`"requiresAcceptance" = true`);
        expect(await accrue(1, '2027-03-10')).toBe('terms-not-accepted');
    });

    it('counts the turnover of an exited participant only up to the exit date', async () => {
        await db.query(`UPDATE rebate_program_participation SET "exitedOn" = '2027-02-01'`);
        await accrue(1);
        await settle(1);
        expect(asked).toEqual(['2027-02-01', '2027-02-01']);
    });

    it('accrues only an active program', async () => {
        await program(`status = 'suspended'`);
        expect(await accrue(1)).toBe('skipped');
        expect(await runner.run(ctx, '2027-02-10')).toMatchObject({ accrued: 0, skipped: 0 });
    });

    it('sends a program settlement with the participation uuid and the program number', async () => {
        const [uuid] = await settle(2);
        expect(await outbound.load(ctx, uuid)).toBeNull();
        await db.query(`UPDATE rebate_settlement SET status = 'confirmed'`);
        expect(await outbound.load(ctx, uuid)).toMatchObject({
            agreementUuid: participation(2),
            agreementNumber: '2000000001',
            partnerUuid: partner(2),
            currencyCode: 'RUB',
            amount: 20_000,
        });
    });
});
