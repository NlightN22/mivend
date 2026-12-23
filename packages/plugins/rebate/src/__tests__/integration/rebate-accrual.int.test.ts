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
import { type RebateFactPort, type RebateTurnover } from '../../rebate-fact-source';

// Real Postgres: idempotent runs, revaluation on a step, linked reversal for a return, unknown facts and parallel runs.
const { schema, extra } = testSchemaOptions('rebate_accrual');
const ctx = {} as never;
const AGREEMENT = '11111111-1111-4111-8111-111111111111';
const SCALE = JSON.stringify([
    { threshold: 100_000, ratePercent: 2 },
    { threshold: 500_000, ratePercent: 3.5 },
]);

let db: DataSource;
let service: RebateAccrualService;
let fact: RebateTurnover | null;

const FACTS = { turnover: async () => fact } as unknown as RebateFactPort;
const asOf = (day: string): string => `2027-01-${day}`;
const slices = (): Promise<
    Array<{ kind: string; amountAccrued: string; correctsSliceUuid: string | null }>
> =>
    db.query(
        `SELECT kind, "amountAccrued"::text, "correctsSliceUuid" FROM rebate_accrual_slice ORDER BY id`,
    );
const total = async (): Promise<number> =>
    (await slices()).reduce((sum, s) => sum + Number(s.amountAccrued), 0);
const turnover = (amount: number): RebateTurnover => ({
    amount,
    dataDate: new Date('2027-01-31T00:00:00Z'),
});

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, version int default 1, "partnerUuid" uuid, currency varchar,
        status varchar, "settlementInterval" varchar, "periodFrom" date, "periodTo" date, scale jsonb, "limitAmount" bigint)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar default 'accrual', "correctsSliceUuid" uuid, "factBase" bigint,
        "ratePercent" numeric(9,4), "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid,
        unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`);
    service = new RebateAccrualService(createTestConnection(db), FACTS);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(`TRUNCATE rebate_agreement, rebate_accrual_slice RESTART IDENTITY`);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, "partnerUuid", currency, status, "periodFrom", "periodTo", scale)
         VALUES ($1, gen_random_uuid(), 'RUB', 'active', '2027-01-01', '2027-03-31', $2)`,
        [AGREEMENT, SCALE],
    );
    fact = turnover(400_000);
});

describe('RebateAccrualService on real Postgres', () => {
    it('books the accrual once and adds nothing on a repeat run', async () => {
        expect(await service.accrue(ctx, AGREEMENT, asOf('10'))).toBe('accrued');
        expect(await service.accrue(ctx, AGREEMENT, asOf('11'))).toBe('unchanged');
        expect(await total()).toBe(8_000);
    });

    it('revalues the earlier accrual when a step is reached', async () => {
        await service.accrue(ctx, AGREEMENT, asOf('10'));
        fact = turnover(600_000);
        expect(await service.accrue(ctx, AGREEMENT, asOf('17'))).toBe('accrued');
        expect(await total()).toBe(21_000);
    });

    it('books a linked reversal when a return drops below a step', async () => {
        fact = turnover(600_000);
        await service.accrue(ctx, AGREEMENT, asOf('10'));
        fact = turnover(450_000);
        expect(await service.accrue(ctx, AGREEMENT, asOf('17'))).toBe('reversed');
        const rows = await slices();
        expect(rows[1].kind).toBe('reversal');
        expect(rows[1].correctsSliceUuid).not.toBeNull();
        expect(await total()).toBe(9_000);
    });

    it('treats a missing fact as unknown, never as zero', async () => {
        fact = null;
        expect(await service.accrue(ctx, AGREEMENT, asOf('10'))).toBe('unknown');
        expect(await slices()).toHaveLength(0);
    });

    it('skips an agreement that is not active', async () => {
        await db.query(`UPDATE rebate_agreement SET status = 'suspended'`);
        expect(await service.accrue(ctx, AGREEMENT, asOf('10'))).toBe('skipped');
    });

    it('caps the accrual by the limit', async () => {
        await db.query(`UPDATE rebate_agreement SET "limitAmount" = 5000`);
        await service.accrue(ctx, AGREEMENT, asOf('10'));
        expect(await total()).toBe(5_000);
    });

    it('books one accrual for parallel runs of the same day', async () => {
        await Promise.all([1, 2, 3, 4].map(() => service.accrue(ctx, AGREEMENT, asOf('10'))));
        expect(await slices()).toHaveLength(1);
        expect(await total()).toBe(8_000);
    });
});
