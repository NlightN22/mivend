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
import { RebateFactPort } from '../../rebate-fact-source';
import { RebateSalesLinesPort, type SalesLine } from '../../rebate-sales-lines';

// Real Postgres: sales lines with their weights, unweighed goods left out of kilograms and money, the analytics data date.
const { schema, extra } = testSchemaOptions('rebate_volume');
const ctx = {} as never;
const AGREEMENT = '11111111-1111-4111-8111-111111111111';

let db: DataSource;
let accrual: RebateAccrualService;
let sold: SalesLine[] | null;

const AS_OF = new Date('2027-01-09T03:00:00Z');

const line = (kg: number | null, baseAmount = 100): SalesLine => ({
    documentId: `d-${kg}-${baseAmount}`,
    documentType: baseAmount < 0 ? 'return' : 'sale',
    documentDate: '2027-01-05',
    documentNumber: null,
    baseDocumentId: null,
    productErpId: 'p',
    quantity: 1000,
    baseAmount,
    weightGrams: kg === null ? null : kg * 1000,
});

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', growth jsonb, assortment jsonb, metric varchar,
            id serial primary key, uuid uuid, version int default 1, "partnerUuid" uuid, currency varchar, status varchar,
            "settlementInterval" varchar, "periodFrom" date, "periodTo" date, scale jsonb, "limitAmount" bigint);
        CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint, assortment jsonb, id serial primary key, uuid uuid, "agreementUuid" uuid,
            "agreementVersion" int, "sliceFrom" date, "sliceTo" date, kind varchar default 'accrual', "correctsSliceUuid" uuid,
            "factBase" bigint, "ratePercent" numeric(9,4), "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid,
            "programUuid" uuid, unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`);
    const connection = createTestConnection(db);
    const port = new RebateFactPort();
    const lines = new RebateSalesLinesPort(port);
    lines.register({
        fetch: async (_ctx, query) => {
            query.onDataAsOf?.(AS_OF);
            return sold;
        },
    });
    accrual = new RebateAccrualService(connection, port);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(`TRUNCATE rebate_agreement, rebate_accrual_slice RESTART IDENTITY`);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, "partnerUuid", currency, status, metric, "periodFrom", "periodTo", scale)
         VALUES ($1, gen_random_uuid(), 'RUB', 'active', 'volume', '2027-01-01', '2027-03-31', $2)`,
        [AGREEMENT, JSON.stringify([{ threshold: 200, ratePercent: 3 }])],
    );
});

const slices = (): Promise<unknown[]> =>
    db.query(
        `SELECT "amountAccrued"::int AS amount, "factBase"::int AS base, "volumeKg"::float8 AS kg,
                "unweighedAmount"::int AS unweighed, "factDataDate" AS "asOf" FROM rebate_accrual_slice`,
    );

describe('volume on real Postgres', () => {
    it('accrues the rate of the kilogram step on the money of the weighed goods, net of returns', async () => {
        sold = [line(250, 800_000), line(-25, -80_000), line(null, 5_000)];
        expect(await accrual.accrue(ctx, AGREEMENT, '2027-01-10')).toBe('accrued');
        expect(await slices()).toEqual([
            {
                amount: 21_600,
                base: 720_000,
                kg: 225,
                unweighed: 5_000,
                asOf: expect.any(Date),
            },
        ]);
    });

    it('books nothing for goods without a weight and stays unknown without lines', async () => {
        sold = [line(null, 900_000)];
        await accrual.accrue(ctx, AGREEMENT, '2027-01-10');
        expect(
            await db.query(`SELECT 1 FROM rebate_accrual_slice WHERE "amountAccrued" > 0`),
        ).toEqual([]);
        await db.query(`TRUNCATE rebate_accrual_slice`);
        sold = null;
        expect(await accrual.accrue(ctx, AGREEMENT, '2027-01-10')).toBe('unknown');
    });
});
