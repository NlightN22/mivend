import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import type { RebateFactPort, RebateTurnover } from '../../rebate-fact-source';
import { RebateRecoveryService } from '../../rebate-recovery.service';
import { RebateSettlementLinesService } from '../../rebate-settlement-lines.service';
import { RebateSettlementService } from '../../rebate-settlement.service';
import { createSettlementTables, FakeSalesLines, sale } from './settlement-lines-support';

// Real Postgres: the amount of a period is the accrual on the turnover up to its end minus earlier settlements.
const { schema, extra } = testSchemaOptions('rebate_settlement');
const ctx = {} as never;
const AGREEMENT = '22222222-2222-4222-8222-222222222222';
const SCALE = [{ threshold: 100_000, ratePercent: 2 }];

let db: DataSource;
let service: RebateSettlementService;
let counter = 0;
let turnoverAt: Record<string, number>;
const source = new FakeSalesLines();

const factPort = {
    turnover: async (
        _c: unknown,
        _p: string,
        _cur: string,
        _from: string,
        to: string,
    ): Promise<RebateTurnover | null> =>
        turnoverAt[to] === undefined
            ? null
            : { amount: turnoverAt[to], dataDate: new Date('2027-04-01T00:00:00Z') },
} as unknown as RebateFactPort;

const slice = (from: string, to: string, amount: number, kind = 'accrual'): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind, "factBase", "ratePercent", "amountAccrued", "factDataDate")
         VALUES (gen_random_uuid(), $1, 1, $2, $3, $4, 100000, 2, $5, now())`,
        [AGREEMENT, from, to, kind, amount],
    );
const settlements = (): Promise<
    Array<{ amount: string; settledBefore: string; periodTo: string; factBase: string }>
> =>
    db.query(
        `SELECT amount::text, "settledBefore"::text, "periodTo"::text, "factBase"::text FROM rebate_settlement ORDER BY "periodTo"`,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, version int default 1, status varchar,
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, "partnerUuid" uuid, currency varchar, scale jsonb, "limitAmount" bigint)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
        "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid)`);
    await createSettlementTables(db);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
    const connection = createTestConnection(db);
    const lines = new RebateSettlementLinesService(connection, source as never);
    service = new RebateSettlementService(
        connection,
        numbering as never,
        factPort as never,
        lines,
        new RebateRecoveryService(connection, numbering as never, lines, factPort as never),
        { publish: async () => undefined } as never,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_agreement, rebate_accrual_slice, rebate_settlement, rebate_settlement_line RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, status, "periodFrom", "periodTo", "settlementInterval", "partnerUuid", currency, scale)
         VALUES ($1, 'active', '2027-01-01', '2027-12-31', 'quarter', gen_random_uuid(), 'RUB', $2)`,
        [AGREEMENT, JSON.stringify(SCALE)],
    );
    turnoverAt = { '2027-03-31': 1_000_000 };
    source.docs = ['2027-02-01', '2027-05-01', '2027-08-01', '2027-11-01'].map((d, i) =>
        sale(`s${i}`, d, 'p1', 100_000),
    );
});

describe('RebateSettlementService on real Postgres', () => {
    it('settles an ended quarter once from the turnover up to its end and links the slices', async () => {
        await slice('2027-01-01', '2027-02-10', 8_000);
        await slice('2027-02-10', '2027-03-20', 12_000);
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(1);
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-06')).toHaveLength(0);
        expect(await settlements()).toEqual([
            { amount: '20000', settledBefore: '0', periodTo: '2027-03-31', factBase: '1000000' },
        ]);
        expect(
            await db.query(`SELECT 1 FROM rebate_accrual_slice WHERE "settlementUuid" IS NULL`),
        ).toHaveLength(0);
    });

    it('is not shifted by a slice booked after the period end', async () => {
        await slice('2027-03-20', '2027-03-31', 20_000);
        await slice('2027-03-31', '2027-04-05', 10_000);
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        expect(await settlements()).toEqual([
            { amount: '20000', settledBefore: '0', periodTo: '2027-03-31', factBase: '1000000' },
        ]);
        const inverted = await db.query(
            `SELECT 1 FROM rebate_accrual_slice WHERE "sliceFrom" > "sliceTo"`,
        );
        expect(inverted).toHaveLength(0);
        const open = await db.query(
            `SELECT "sliceTo"::text FROM rebate_accrual_slice WHERE "settlementUuid" IS NULL`,
        );
        expect(open).toEqual([{ sliceTo: '2027-04-05' }]);
    });

    it('pays the second quarter as the difference to what was paid and carries a return forward', async () => {
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        turnoverAt['2027-06-30'] = 1_500_000;
        await service.settleDue(ctx, AGREEMENT, '2027-07-05');
        turnoverAt['2027-09-30'] = 1_100_000;
        expect(await service.settleDue(ctx, AGREEMENT, '2027-10-05')).toHaveLength(0);
        turnoverAt['2027-12-31'] = 2_000_000;
        await service.settleDue(ctx, AGREEMENT, '2028-01-05');
        expect((await settlements()).map(s => [s.amount, s.settledBefore])).toEqual([
            ['20000', '0'],
            ['10000', '20000'],
            ['10000', '30000'],
        ]);
    });

    it('settles nothing while the fact is unknown, and settles on the next run', async () => {
        delete turnoverAt['2027-03-31'];
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(0);
        turnoverAt['2027-03-31'] = 500_000;
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-06')).toHaveLength(1);
    });

    it('does not settle a period that has not ended or has nothing to pay', async () => {
        expect(await service.settleDue(ctx, AGREEMENT, '2027-03-31')).toHaveLength(0);
        turnoverAt['2027-03-31'] = 50_000;
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(0);
    });

    it('caps the payout by the limit', async () => {
        await db.query(`UPDATE rebate_agreement SET "limitAmount" = 5000`);
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        expect((await settlements())[0].amount).toBe('5000');
    });

    it('creates one settlement for parallel runs', async () => {
        await Promise.all([1, 2, 3, 4].map(() => service.settleDue(ctx, AGREEMENT, '2027-04-05')));
        expect(await settlements()).toHaveLength(1);
    });
});
