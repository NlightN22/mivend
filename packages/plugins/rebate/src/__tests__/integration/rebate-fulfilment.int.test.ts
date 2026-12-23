import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateFactPort } from '../../rebate-fact-source';
import { resolveGoal } from '../../rebate-fulfilment-snapshot';
import { RebateRecoveryService } from '../../rebate-recovery.service';
import { RebateSalesLinesPort, type SalesLine } from '../../rebate-sales-lines';
import { RebateSettlementLinesService } from '../../rebate-settlement-lines.service';
import { RebateSettlementService } from '../../rebate-settlement.service';
import { createSettlementTables, sale, saleReturn } from './settlement-lines-support';

// Real Postgres: the commitment snapshot, the 100 percent condition at settlement and the full reclaim after a return.
const { schema, extra } = testSchemaOptions('rebate_fulfilment');
const ctx = {} as never;
const AGREEMENT = '55555555-5555-4555-8555-555555555555';
const PARTNER = '66666666-6666-4666-8666-666666666666';
const COMMITMENT = '77777777-7777-4777-8777-777777777777';

let db: DataSource;
let service: RebateSettlementService;
let docs: SalesLine[];
let counter = 0;

const brand = (m: string, line: SalesLine): SalesLine => ({ ...line, productErpId: m });
const resolve = (patch: Record<string, unknown> = {}): ReturnType<typeof resolveGoal> =>
    resolveGoal(createTestConnection(db), ctx, {
        partnerUuid: PARTNER,
        currency: 'RUB',
        periodFrom: '2027-01-01',
        periodTo: '2027-03-31',
        metric: 'commitment-fulfilment',
        goalAmount: null,
        goalPartnerCommitmentUuid: COMMITMENT,
        ...patch,
    });
const rows = (): Promise<Array<{ kind: string; amount: string; kg: number | null }>> =>
    db.query(
        `SELECT kind, amount::text, "volumeKg"::float8 AS kg FROM rebate_settlement ORDER BY id`,
    );
const settle = (): Promise<string[]> => service.settleDue(ctx, AGREEMENT, '2027-04-05');

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(`CREATE TABLE partner_commitment (uuid uuid, number varchar, "partnerId" int, kind varchar, scope varchar,
        "brandManufacturerId" varchar, "productCategoryId" varchar, currency varchar, target numeric(18,3), status varchar,
        "validFrom" date, "validTo" date)`);
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', growth jsonb, assortment jsonb, metric varchar, uuid uuid, version int default 1, status varchar,
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, "partnerUuid" uuid, currency varchar, scale jsonb, "limitAmount" bigint)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint, assortment jsonb, id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
        "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid)`);
    await createSettlementTables(db);
    const connection = createTestConnection(db);
    const facts = new RebateFactPort();
    const port = new RebateSalesLinesPort(facts);
    // Product ids stand for brands: the source applies the brand condition as analytics does.
    port.register({
        fetch: async (_c, q) =>
            docs.filter(
                d =>
                    d.documentDate >= q.from &&
                    d.documentDate <= q.to &&
                    (!q.documentIds?.length || q.documentIds.includes(d.documentId)) &&
                    (q.condition?.manufacturerIds?.includes(d.productErpId) ?? true),
            ),
    });
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` } as never;
    const lines = new RebateSettlementLinesService(connection, port);
    const recovery = new RebateRecoveryService(connection, numbering, lines, facts);
    service = new RebateSettlementService(connection, numbering, facts, lines, recovery, {
        publish: async () => undefined,
    } as never);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE partner, partner_commitment, rebate_agreement, rebate_accrual_slice, rebate_settlement, rebate_settlement_line RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
    await db.query(
        `INSERT INTO partner_commitment (uuid, number, "partnerId", kind, scope, "brandManufacturerId", currency, target, status, "validFrom", "validTo")
         VALUES ($1, '900', 1, 'amount', 'brand', 'm1', 'RUB', 10000, 'effective', '2027-01-01', '2027-03-31')`,
        [COMMITMENT],
    );
    docs = [brand('m1', sale('s1', '2027-02-01', 'x', 900_000))];
});

async function agreement(): Promise<void> {
    const { terms } = await resolve();
    await db.query(
        `INSERT INTO rebate_agreement (uuid, status, metric, "periodFrom", "periodTo", "settlementInterval", "partnerUuid", currency, scale, "commitmentTerms")
         VALUES ($1, 'active', 'commitment-fulfilment', '2027-01-01', '2027-03-31', 'end', $2, 'RUB', $3, $4)`,
        [AGREEMENT, PARTNER, JSON.stringify([{ threshold: 100, ratePercent: 3 }]), terms],
    );
}

describe('commitment snapshot', () => {
    it('copies the terms in the unit of the commitment', async () => {
        expect((await resolve()).terms).toEqual({
            number: '900',
            kind: 'amount',
            target: 1_000_000,
            scope: 'brand',
            manufacturerId: 'm1',
            categoryId: null,
        });
        await db.query(`UPDATE partner_commitment SET kind = 'weight', currency = NULL`);
        expect((await resolve()).terms).toMatchObject({ kind: 'weight', target: 10_000 });
    });

    it('refuses a commitment it cannot judge by', async () => {
        const issue = async (patch = {}): Promise<string[]> => (await resolve(patch)).issues;
        expect(await issue({ partnerUuid: AGREEMENT })).toEqual(['GOAL_COMMITMENT_NOT_FOUND']);
        expect(await issue({ currency: 'EUR' })).toEqual(['GOAL_COMMITMENT_UNCOMPARABLE']);
        expect(await issue({ periodTo: '2027-06-30' })).toEqual(['GOAL_COMMITMENT_PERIOD']);
        await db.query(`UPDATE partner_commitment SET kind = 'volume'`);
        expect(await issue()).toEqual(['GOAL_COMMITMENT_UNCOMPARABLE']);
        await db.query(`UPDATE partner_commitment SET status = 'draft'`);
        expect(await issue()).toEqual(['GOAL_COMMITMENT_NOT_EFFECTIVE']);
    });
});

describe('fulfilment settlement', () => {
    it('pays nothing while purchases of the commitment goods are below the target', async () => {
        docs.push(brand('m2', sale('s2', '2027-02-02', 'x', 5_000_000)));
        await agreement();
        expect(await settle()).toEqual([]);
    });

    it('pays the rate on the commitment purchases once, and reclaims all when a return drops it', async () => {
        docs = [
            brand('m1', sale('s1', '2027-02-01', 'x', 1_200_000)),
            brand('m2', sale('s2', '2027-02-02', 'x', 5_000_000)),
        ];
        await agreement();
        expect(await settle()).toHaveLength(1);
        expect(await settle()).toEqual([]);
        expect(await rows()).toEqual([{ kind: 'regular', amount: '36000', kg: null }]);
        await db.query(`UPDATE rebate_settlement SET status = 'confirmed'`);
        docs.push(brand('m1', saleReturn('r1', '2027-04-02', 'x', 300_000, 's1')));
        await settle();
        expect((await rows())[1]).toEqual({ kind: 'recovery', amount: '-36000', kg: null });
    });
});
