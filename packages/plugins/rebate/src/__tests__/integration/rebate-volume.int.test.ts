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
import type { RebateSalesLinesPort, SalesLine } from '../../rebate-sales-lines';
import { RebateVolumeService } from '../../rebate-volume.service';

// Real Postgres: weights of the sold products, returns netted out, a missing weight keeps the fact unknown, accrual on kilograms.
const { schema, extra } = testSchemaOptions('rebate_volume');
const ctx = {} as never;
const AGREEMENT = '11111111-1111-4111-8111-111111111111';

let db: DataSource;
let accrual: RebateAccrualService;
let volumes: RebateVolumeService;
let sold: SalesLine[] | null;

const line = (productErpId: string, quantity: number | null): SalesLine => ({
    documentId: `d-${productErpId}-${quantity}`,
    documentType: quantity !== null && quantity < 0 ? 'return' : 'sale',
    documentDate: '2027-01-05',
    documentNumber: null,
    baseDocumentId: null,
    productErpId,
    quantity,
    baseAmount: 100,
});

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE product (id serial primary key, "customFieldsExternalid" varchar);
        CREATE TABLE product_variant (id serial primary key, "productId" int, "customFieldsWeight" double precision,
            "customFieldsUnitweightkg" double precision, "customFieldsUnitratiotobase" double precision);
        CREATE TABLE rebate_agreement ("scaleMethod" varchar not null default 'whole-turnover', growth jsonb, assortment jsonb, metric varchar,
            id serial primary key, uuid uuid, version int default 1, "partnerUuid" uuid, currency varchar, status varchar,
            "settlementInterval" varchar, "periodFrom" date, "periodTo" date, scale jsonb, "limitAmount" bigint);
        CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), assortment jsonb, id serial primary key, uuid uuid, "agreementUuid" uuid,
            "agreementVersion" int, "sliceFrom" date, "sliceTo" date, kind varchar default 'accrual', "correctsSliceUuid" uuid,
            "factBase" bigint, "ratePercent" numeric(9,4), "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid,
            "programUuid" uuid, unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`);
    // own weight; sales unit of 12 pieces weighing 6 kg; no weight at all
    await db.query(`INSERT INTO product ("customFieldsExternalid") VALUES ('own'), ('unit'), ('none');
        INSERT INTO product_variant ("productId", "customFieldsWeight", "customFieldsUnitweightkg", "customFieldsUnitratiotobase")
        VALUES (1, 2.5, NULL, NULL), (2, NULL, 6, 12), (3, 0, NULL, NULL)`);
    const connection = createTestConnection(db);
    const port = new RebateFactPort();
    port.register({
        turnover: async () => ({ amount: 1_000_000, dataDate: new Date() }),
        boughtItems: async () => null,
    });
    const lines = { lines: async () => sold } as unknown as RebateSalesLinesPort;
    volumes = new RebateVolumeService(connection, lines, port);
    volumes.onApplicationBootstrap();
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

describe('volume on real Postgres', () => {
    it('weighs the sales net of returns by the own or the sales unit weight', async () => {
        // 100 * 2.5 - 10 * 2.5 + 24 * 0.5 = 237 kg
        sold = [line('own', 100_000), line('own', -10_000), line('unit', 24_000)];
        expect(await volumes.weigh(ctx, sold)).toBe(237);
    });

    it('stays unknown without a weight, a quantity or a product, and books nothing', async () => {
        for (const bad of [line('none', 1000), line('own', null), line('missing', 1000)]) {
            sold = [line('own', 100_000), bad];
            expect(await accrual.accrue(ctx, AGREEMENT, '2027-01-10')).toBe('unknown');
        }
        expect(await db.query(`SELECT 1 FROM rebate_accrual_slice`)).toHaveLength(0);
    });

    it('accrues the rate of the kilogram step on the money and keeps the weight', async () => {
        sold = [line('own', 80_000)];
        expect(await accrual.accrue(ctx, AGREEMENT, '2027-01-10')).toBe('accrued');
        const [slice] = await db.query(
            `SELECT "amountAccrued"::int AS amount, "volumeKg"::float8 AS kg FROM rebate_accrual_slice`,
        );
        expect(slice).toEqual({ amount: 30_000, kg: 200 });
    });
});
