import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    Territory,
    TerritoryCounterpartyProduct,
    PartnerTerritoryMember,
    TerritoryProductRange,
    TerritoryProductRule,
    ProductScope,
    ProductScopeVersion,
} from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    mirrorPartnerOf,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    seedPartnerMember,
} from 'shared';

import { SalesPlanVersionRange } from '../../entities/sales-plan-version-range.entity';
import { SalesPlanVersionRule } from '../../entities/sales-plan-version-rule.entity';
import { PartnerLinksService } from '../../partner-links.service';
import { PlanRangeFreezeService } from '../../plan-range-freeze.service';
import { TerritoryRangeRowsService } from '../../territory-range-rows.service';

// Real Postgres: freezing the product periods of the partners of a version and reading the units back in ERP ids.
const { schema, extra } = testSchemaOptions('territory_range_rows');
const ENTITIES = [
    SalesChannel,
    Territory,
    TerritoryProductRange,
    TerritoryCounterpartyProduct,
    TerritoryProductRule,
    ProductScope,
    ProductScopeVersion,
    PartnerTerritoryMember,
    Partner,
    PartnerCounterparty,
    SalesPlanVersionRange,
    SalesPlanVersionRule,
    Counterparty,
    CounterpartyGroupErp,
];
const ctx = testRequestContext;
let dataSource: DataSource;
let service: TerritoryRangeRowsService;
let freeze: PlanRangeFreezeService;
let primary: number;
let productA: number;
let productB: number;

const period = { from: '2026-12-01', to: '2026-12-31' };

async function installExtension(): Promise<void> {
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    const runner = bootstrap.createQueryRunner();
    try {
        await runner.query('SELECT pg_advisory_lock(446001)');
        await runner.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
        await runner.query('SELECT pg_advisory_unlock(446001)');
    } finally {
        await runner.release();
        await bootstrap.destroy();
    }
}

const territory = async (type: 'primary' | 'product', channelId: number): Promise<number> =>
    Number(
        (
            await dataSource.query(
                `INSERT INTO "territory" ("uuid", "name", "departmentErpId", "channelId", "headAdministratorId", "type")
                 VALUES (gen_random_uuid(), $1, 'dept-1', $2, '1', $3) RETURNING id`,
                [`T ${type} ${channelId}`, channelId, type],
            )
        )[0].id,
    );

const counterparty = async (erpId: string): Promise<number> =>
    Number(
        (
            await dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId,
                    legalName: erpId,
                    shortName: erpId,
                    isActive: true,
                } as never),
            )
        ).id,
    );

const product = async (erpId: string | null): Promise<number> =>
    Number(
        (
            await dataSource.query(
                `INSERT INTO "product" ("customFieldsExternalid") VALUES ($1) RETURNING id`,
                [erpId],
            )
        )[0].id,
    );

const slice = (
    counterpartyId: number,
    channelId: number,
    productId: number,
    territoryId: number,
    validFrom: string,
    validTo: string | null,
): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO "territory_counterparty_product" ("counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [counterpartyId, channelId, productId, territoryId, validFrom, validTo],
    );

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    await installExtension();
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "product" ("id" serial PRIMARY KEY, "customFieldsExternalid" varchar)`,
    );
    service = new TerritoryRangeRowsService(
        createTestConnection(dataSource),
        new PartnerLinksService(createTestConnection(dataSource)),
    );
    freeze = new PlanRangeFreezeService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE "sales_plan_version_range", "sales_plan_version_rule", "territory_counterparty_product", "partner_territory_member", "partner_counterparty", "partner", "territory", "sales_channel", "counterparty", "product" RESTART IDENTITY CASCADE',
    );
    await dataSource.query(
        `INSERT INTO "sales_channel" ("uuid", "name", "active") VALUES (gen_random_uuid(), 'b2b', true), (gen_random_uuid(), 'retail', true)`,
    );
    primary = await territory('primary', 1);
    productA = await product('product-a');
    productB = await product('product-b');
});

const partnerUuid = async (partnerId: number): Promise<string> =>
    (await dataSource.query('SELECT uuid FROM partner WHERE id = $1', [partnerId]))[0].uuid;

// A partner of its own with a dated link, for the counterparties that move between partners.
const partner = async (name: string): Promise<{ id: number; uuid: string }> => {
    const [row] = await dataSource.query(
        `INSERT INTO partner (uuid, number, name, status) VALUES (gen_random_uuid(), $1, $1, 'active') RETURNING id, uuid`,
        [name],
    );
    return { id: Number(row.id), uuid: row.uuid };
};
const link = (
    partnerId: number,
    counterpartyId: number,
    from: string,
    to: string | null,
): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo") VALUES ($1, $2, $3, $4)`,
        [partnerId, counterpartyId, from, to],
    );

// The mirror partner of a counterparty, as the territory writers of the tests create it.
const mirror = async (counterpartyId: number): Promise<string> =>
    partnerUuid(await mirrorPartnerOf(dataSource, counterpartyId));

// Freezes version 1 from the live rows, then reads it back.
const frozen = async (
    territoryId: number,
    partners: string[],
): ReturnType<TerritoryRangeRowsService['rangesFor']> => {
    await freeze.drop(ctx, 1);
    await freeze.capture(ctx, 1, { territoryId, partners, period });
    return service.rangesFor(ctx, territoryId, partners, period);
};
const frozenRows = (): Promise<Array<Record<string, string | null>>> =>
    dataSource.query(
        `SELECT "partnerUuid"::text AS "partnerUuid", "productErpId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
         FROM "sales_plan_version_range" WHERE "versionId" = 1 ORDER BY 1, 2, 3`,
    );

describe('TerritoryRangeRowsService', () => {
    it('a primary plan reads the ranges of the product territories of its partners in its channel, by the days of the link and the member', async () => {
        const c1 = await counterparty('c1');
        const product1 = await territory('product', 1);
        const otherChannel = await territory('product', 2);
        await slice(c1, 1, productA, product1, '2026-01-01', null);
        await slice(c1, 2, productB, otherChannel, '2026-01-01', null);
        await seedPartnerMember(dataSource, {
            territoryId: primary,
            counterpartyId: c1,
            channelId: 1,
            validFrom: '2026-01-01',
            validTo: '2026-12-15',
        });
        const uuid = await mirror(c1);
        const found = await frozen(primary, [uuid]);
        expect(found).toEqual({
            mode: 'primary',
            rows: [
                {
                    unit: `${uuid}|c1`,
                    productErpId: 'product-a',
                    productTerritoryId: product1,
                    validFrom: '2026-01-01',
                    validTo: null,
                },
            ],
            membership: new Map([[`${uuid}|c1`, [{ from: '2026-01-01', to: '2026-12-15' }]]]),
        });
        expect(await frozenRows()).toEqual([
            {
                partnerUuid: uuid,
                productErpId: 'product-a',
                validFrom: '2026-01-01',
                validTo: null,
            },
        ]);
    });

    it('a partner that moved from a territory of another segment leaves the days of the former one to it', async () => {
        const c1 = await counterparty('c1');
        const product1 = await territory('product', 2);
        const second = await territory('primary', 2);
        await slice(c1, 2, productA, product1, '2026-01-01', null);
        await seedPartnerMember(dataSource, {
            territoryId: primary,
            counterpartyId: c1,
            channelId: 1,
            validFrom: '2026-01-01',
            validTo: '2026-12-15',
        });
        await seedPartnerMember(dataSource, {
            territoryId: second,
            counterpartyId: c1,
            channelId: 2,
            validFrom: '2026-12-15',
            validTo: null,
        });
        const uuid = await mirror(c1);
        const found = await frozen(second, [uuid]);
        expect(found?.membership).toEqual(
            new Map([[`${uuid}|c1`, [{ from: '2026-12-15', to: null }]]]),
        );
    });

    it('a product plan reads only its own ranges and counts a unit on the days of its link', async () => {
        const c1 = await counterparty('c1');
        const mine = await territory('product', 1);
        const theirs = await territory('product', 1);
        await slice(c1, 1, productA, mine, '2026-01-01', null);
        await slice(c1, 1, productB, theirs, '2026-01-01', null);
        const uuid = await mirror(c1);
        const found = await frozen(mine, [uuid]);
        expect(found?.mode).toBe('product');
        expect(found?.membership).toEqual(
            new Map([[`${uuid}|c1`, [{ from: '1970-01-01', to: null }]]]),
        );
        expect(found?.rows.map(r => r.productErpId)).toEqual(['product-a']);
    });

    it('leaves out ranges outside the period, partners outside the list and products without an ERP id', async () => {
        const c1 = await counterparty('c1');
        const c2 = await counterparty('c2');
        const noErp = await product(null);
        const t = await territory('product', 1);
        await slice(c1, 1, productA, t, '2026-01-01', '2026-12-01');
        await slice(c1, 1, productB, t, '2027-01-01', null);
        await slice(c1, 1, noErp, t, '2026-01-01', null);
        await slice(c2, 1, productA, t, '2026-01-01', null);
        const [u1, u2] = [await mirror(c1), await mirror(c2)];
        expect((await frozen(primary, [u1]))?.rows).toEqual([]);
        expect((await frozen(primary, [u2]))?.rows).toHaveLength(1);
    });

    it('answers null for no partners', async () => {
        expect(await frozen(primary, [])).toBeNull();
    });

    it('freezes one row per partner and product when two counterparties of the partner hold the same range', async () => {
        const [c1, c2] = [await counterparty('c1'), await counterparty('c2')];
        const t = await territory('product', 1);
        const p = await partner('shared');
        await link(p.id, c1, '2026-01-01', null);
        await link(p.id, c2, '2026-01-01', null);
        await slice(c1, 1, productA, t, '2026-01-01', null);
        await slice(c2, 1, productA, t, '2026-03-01', null);
        const found = await frozen(t, [p.uuid]);
        expect(found?.rows.map(r => r.unit).sort()).toEqual([`${p.uuid}|c1`, `${p.uuid}|c2`]);
        expect(await frozenRows()).toEqual([
            {
                partnerUuid: p.uuid,
                productErpId: 'product-a',
                validFrom: '2026-01-01',
                validTo: null,
            },
        ]);
        expect(await freeze.matches(ctx, 1, { territoryId: t, partners: [p.uuid], period })).toBe(
            true,
        );
    });

    it('cuts the range of a counterparty that moved between partners at the day of the move', async () => {
        const c1 = await counterparty('c1');
        const t = await territory('product', 1);
        const [a, b] = [await partner('a'), await partner('b')];
        await link(a.id, c1, '2026-01-01', '2026-12-15');
        await link(b.id, c1, '2026-12-15', null);
        await slice(c1, 1, productA, t, '2026-01-01', null);
        const found = await frozen(t, [a.uuid, b.uuid]);
        const byUnit = (unit: string): unknown[] | undefined =>
            found?.rows.filter(r => r.unit === unit);
        expect(byUnit(`${a.uuid}|c1`)).toEqual([
            expect.objectContaining({ validFrom: '2026-01-01', validTo: '2026-12-15' }),
        ]);
        expect(byUnit(`${b.uuid}|c1`)).toEqual([
            expect.objectContaining({ validFrom: '2026-12-15', validTo: null }),
        ]);
        expect(found?.membership.get(`${a.uuid}|c1`)).toEqual([
            { from: '2026-01-01', to: '2026-12-15' },
        ]);
        expect(found?.membership.get(`${b.uuid}|c1`)).toEqual([{ from: '2026-12-15', to: null }]);
        expect(await frozenRows()).toEqual(
            [
                {
                    partnerUuid: a.uuid,
                    productErpId: 'product-a',
                    validFrom: '2026-01-01',
                    validTo: '2026-12-15',
                },
                {
                    partnerUuid: b.uuid,
                    productErpId: 'product-a',
                    validFrom: '2026-12-15',
                    validTo: null,
                },
            ].sort((x, y) => String(x.partnerUuid).localeCompare(String(y.partnerUuid))),
        );
    });

    it('sees a change of the live range against the frozen one', async () => {
        const c1 = await counterparty('c1');
        const t = await territory('product', 1);
        await slice(c1, 1, productA, t, '2026-01-01', null);
        const uuid = await mirror(c1);
        await frozen(t, [uuid]);
        await slice(c1, 1, productB, t, '2026-01-01', null);
        expect(await freeze.matches(ctx, 1, { territoryId: t, partners: [uuid], period })).toBe(
            false,
        );
    });
});
