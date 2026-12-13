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
    TerritoryMember,
    PartnerTerritoryMember,
    TerritoryProductRange,
    TerritoryProductRule,
} from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    installPartnerMemberMirror,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { SalesPlanVersionRange } from '../../entities/sales-plan-version-range.entity';
import { SalesPlanVersionRule } from '../../entities/sales-plan-version-rule.entity';
import { PlanRangeFreezeService } from '../../plan-range-freeze.service';
import { TerritoryRangeRowsService } from '../../territory-range-rows.service';

// Real Postgres: freezing the derived counterparty x product periods of a version and reading them back in ERP ids.
const { schema, extra } = testSchemaOptions('territory_range_rows');
const ENTITIES = [
    SalesChannel,
    Territory,
    TerritoryProductRange,
    TerritoryCounterpartyProduct,
    TerritoryProductRule,
    TerritoryMember,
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
    await installPartnerMemberMirror(dataSource);
    await dataSource.query(
        `CREATE TABLE "product" ("id" serial PRIMARY KEY, "customFieldsExternalid" varchar)`,
    );
    service = new TerritoryRangeRowsService(createTestConnection(dataSource));
    freeze = new PlanRangeFreezeService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE "sales_plan_version_range", "sales_plan_version_rule", "territory_counterparty_product", "territory_member", "partner_territory_member", "partner_counterparty", "partner", "territory", "sales_channel", "counterparty", "product" RESTART IDENTITY CASCADE',
    );
    await dataSource.query(
        `INSERT INTO "sales_channel" ("uuid", "name", "active") VALUES (gen_random_uuid(), 'b2b', true), (gen_random_uuid(), 'retail', true)`,
    );
    primary = await territory('primary', 1);
    productA = await product('product-a');
    productB = await product('product-b');
});

// Freezes version 1 from the live rows, then reads it back.
const frozen = async (
    territoryId: number,
    customers: string[],
): ReturnType<TerritoryRangeRowsService['rangesFor']> => {
    await freeze.drop(ctx, 1);
    await freeze.capture(ctx, 1, { territoryId, customers, period });
    return service.rangesFor(ctx, territoryId, customers, period);
};

describe('TerritoryRangeRowsService', () => {
    it('a primary plan reads the ranges of the product territories of its customers in its channel', async () => {
        const c1 = await counterparty('c1');
        const product1 = await territory('product', 1);
        const otherChannel = await territory('product', 2);
        await slice(c1, 1, productA, product1, '2026-01-01', null);
        await slice(c1, 2, productB, otherChannel, '2026-01-01', null);
        await dataSource.query(
            `INSERT INTO "territory_member" ("uuid", "territoryId", "counterpartyId", "channelId", "kind", "validFrom", "validTo")
             VALUES (gen_random_uuid(), $1, $2, 1, 'primary', '2026-01-01', '2026-12-15')`,
            [primary, c1],
        );
        const found = await frozen(primary, ['c1']);
        expect(found).toEqual({
            mode: 'primary',
            rows: [
                {
                    customerErpId: 'c1',
                    productErpId: 'product-a',
                    productTerritoryId: product1,
                    validFrom: '2026-01-01',
                    validTo: null,
                },
            ],
            membership: new Map([['c1', [{ from: '2026-01-01', to: '2026-12-15' }]]]),
        });
    });

    it('a product plan reads only its own ranges', async () => {
        const c1 = await counterparty('c1');
        const mine = await territory('product', 1);
        const theirs = await territory('product', 1);
        await slice(c1, 1, productA, mine, '2026-01-01', null);
        await slice(c1, 1, productB, theirs, '2026-01-01', null);
        const found = await frozen(mine, ['c1']);
        expect([found?.mode, found?.membership]).toEqual(['product', null]);
        expect(found?.rows.map(r => r.productErpId)).toEqual(['product-a']);
    });

    it('leaves out ranges outside the period, customers outside the list and products without an ERP id', async () => {
        const c1 = await counterparty('c1');
        const c2 = await counterparty('c2');
        const noErp = await product(null);
        const t = await territory('product', 1);
        await slice(c1, 1, productA, t, '2026-01-01', '2026-12-01');
        await slice(c1, 1, productB, t, '2027-01-01', null);
        await slice(c1, 1, noErp, t, '2026-01-01', null);
        await slice(c2, 1, productA, t, '2026-01-01', null);
        expect((await frozen(primary, ['c1']))?.rows).toEqual([]);
        expect((await frozen(primary, ['c2']))?.rows).toHaveLength(1);
    });

    it('answers null for no customers', async () => {
        expect(await frozen(primary, [])).toBeNull();
    });
});
