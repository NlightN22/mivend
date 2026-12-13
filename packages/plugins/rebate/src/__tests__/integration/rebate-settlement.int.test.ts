import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateAccrualService } from '../../rebate-accrual.service';
import type { RebateFactPort, RebateTurnover } from '../../rebate-fact-source';
import { RebateSettlementService } from '../../rebate-settlement.service';

// Real Postgres: one settlement per period, repeat and parallel runs create nothing more, reversals net out.
const { schema, extra } = testSchemaOptions('rebate_settlement');
const ctx = {} as never;
const AGREEMENT = '22222222-2222-4222-8222-222222222222';

let db: DataSource;
let service: RebateSettlementService;
let counter = 0;
let accrue: (ctx: never, uuid: string, asOf: string) => Promise<string>;
let fact: RebateTurnover | null;

const slice = (to: string, amount: number, kind = 'accrual'): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind, "factBase", "ratePercent", "amountAccrued", "factDataDate")
         VALUES (gen_random_uuid(), $1, 1, '2027-01-01', $2, $3, 100000, 2, $4, now())`,
        [AGREEMENT, to, kind, amount],
    );
const settlements = (): Promise<
    Array<{ amount: string; settledBefore: string; periodTo: string }>
> =>
    db.query(
        `SELECT amount::text, "settledBefore"::text, "periodTo"::text FROM rebate_settlement ORDER BY "periodTo"`,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement (id serial primary key, uuid uuid, version int default 1, status varchar,
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, "partnerUuid" uuid, currency varchar, scale jsonb, "limitAmount" bigint)`);
    await db.query(`CREATE TABLE rebate_accrual_slice (id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
        "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`);
    await db.query(`CREATE TABLE rebate_settlement (id serial primary key, uuid uuid, number varchar unique, "agreementUuid" uuid,
        "agreementVersion" int, "periodFrom" date, "periodTo" date, "factBase" bigint, "ratePercent" numeric(9,4),
        "settledBefore" bigint, amount bigint, unique ("agreementUuid", "periodFrom", "periodTo"))`);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
    const connection = createTestConnection(db);
    const real = new RebateAccrualService(connection, {
        turnover: async () => fact,
    } as unknown as RebateFactPort);
    accrue = (c, uuid, asOf) => real.accrue(c as never, uuid, asOf);
    service = new RebateSettlementService(
        connection,
        numbering as never,
        { publish: async () => undefined } as never,
        { accrue: (c: never, uuid: string, asOf: string) => accrue(c, uuid, asOf) } as never,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_agreement, rebate_accrual_slice, rebate_settlement RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, status, "periodFrom", "periodTo", "settlementInterval", "partnerUuid", currency, scale)
         VALUES ($1, 'active', '2027-01-01', '2027-12-31', 'quarter', gen_random_uuid(), 'RUB', $2)`,
        [AGREEMENT, JSON.stringify([{ threshold: 100_000, ratePercent: 2 }])],
    );
    accrue = async () => 'unchanged';
    fact = null;
});

describe('RebateSettlementService on real Postgres', () => {
    it('settles an ended quarter once and links the slices', async () => {
        await slice('2027-02-10', 1_000);
        await slice('2027-03-20', 500);
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(1);
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-06')).toHaveLength(0);
        expect(await settlements()).toEqual([
            { amount: '1500', settledBefore: '0', periodTo: '2027-03-31' },
        ]);
        const open = await db.query(
            `SELECT 1 FROM rebate_accrual_slice WHERE "settlementUuid" IS NULL`,
        );
        expect(open).toHaveLength(0);
    });

    it('nets a reversal and carries the earlier settlements as settledBefore', async () => {
        await slice('2027-03-20', 1_000);
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        await slice('2027-05-10', 800);
        await slice('2027-06-10', -300, 'reversal');
        await service.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect((await settlements()).map(s => [s.amount, s.settledBefore])).toEqual([
            ['1000', '0'],
            ['500', '1000'],
        ]);
    });

    it('does not settle a period that has not ended or has nothing to pay', async () => {
        await slice('2027-02-10', 1_000);
        expect(await service.settleDue(ctx, AGREEMENT, '2027-03-31')).toHaveLength(0);
        await db.query(`TRUNCATE rebate_accrual_slice`);
        await slice('2027-02-10', -50, 'reversal');
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(0);
    });

    it('creates one settlement for parallel runs', async () => {
        await slice('2027-02-10', 1_000);
        await Promise.all([1, 2, 3, 4].map(() => service.settleDue(ctx, AGREEMENT, '2027-04-05')));
        expect(await settlements()).toHaveLength(1);
    });

    it('accrues the last days up to the period end before it settles', async () => {
        const real = new RebateAccrualService(createTestConnection(db), {
            turnover: async () => fact,
        } as unknown as RebateFactPort);
        accrue = (c, uuid, asOf) => real.accrue(c as never, uuid, asOf);
        fact = { amount: 1_000_000, dataDate: new Date('2027-04-01T00:00:00Z') };
        await slice('2027-03-20', 10_000);
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(1);
        const [row] = await settlements();
        expect(row).toMatchObject({ amount: '20000', periodTo: '2027-03-31' });
        const [{ sliceTo }] = await db.query(
            `SELECT "sliceTo"::text FROM rebate_accrual_slice ORDER BY "sliceTo" DESC LIMIT 1`,
        );
        expect(sliceTo).toBe('2027-03-31');
    });

    it('settles nothing while the fact is unknown, and settles on the next run', async () => {
        const real = new RebateAccrualService(createTestConnection(db), {
            turnover: async () => fact,
        } as unknown as RebateFactPort);
        accrue = (c, uuid, asOf) => real.accrue(c as never, uuid, asOf);
        await slice('2027-03-20', 10_000);
        fact = null;
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(0);
        fact = { amount: 500_000, dataDate: new Date('2027-04-01T00:00:00Z') };
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-06')).toHaveLength(1);
    });
});
