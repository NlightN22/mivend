import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';

import { DiscountGrant } from '../../discount-grant.entity';
import { DiscountGrantApplyService } from '../../discount-grant-apply.service';
import { DiscountGrantRequest } from '../../discount-grant-request.entity';
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountRule } from '../../discount-rule.entity';
import { DiscountRuleService } from '../../discount-rule.service';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { MarketingActivityService } from '../../marketing-activity.service';

const ctx = Object.assign(Object.create(testRequestContext), {
    channel: { defaultCurrencyCode: 'RUB' },
}) as typeof testRequestContext;
const TYPE = 'price-type-wholesale';
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_marketing_fixed_price');
const ENTITIES = [
    Counterparty,
    Partner,
    PartnerCounterparty,
    DiscountGrantRequest,
    DiscountRegistryEntry,
    DiscountRule,
    DiscountGrant,
    MarketingActivity,
    MarketingActivityMechanic,
    MarketingBudgetConsumption,
];

let dataSource: DataSource;
let marketing: MarketingActivityService;
let apply: DiscountGrantApplyService;
let seq = 0;

const accessScope = {
    getActorErpId: async () => 'manager-1',
    getActorAdministrator: async () => ({ id: '1', name: 'Manager One' }),
} as never;
const numbering = { next: async () => String(1000 + ++seq) } as never;

const create = (mechanic: object) =>
    marketing.create(ctx, {
        title: 'Autumn set',
        priceTypeCode: TYPE,
        periodFrom: day(-1).toISOString(),
        periodTo: day(30).toISOString(),
        justification: 'season',
        ...mechanic,
    });

async function approveTwice(): Promise<void> {
    const request = await dataSource
        .getRepository(DiscountGrantRequest)
        .findOneOrFail({ where: {}, order: { id: 'DESC' } });
    const decision = {
        requestId: Number(request.id),
        version: 1,
        outcome: 'approved' as const,
        comment: null,
    };
    await apply.applyDecision(ctx, decision);
    await Promise.all([apply.applyDecision(ctx, decision), apply.applyDecision(ctx, decision)]);
}

const stored = () => dataSource.getRepository(DiscountRule).find({ order: { id: 'ASC' } });

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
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
        `CREATE TABLE product (id int PRIMARY KEY, "deletedAt" timestamp, "customFieldsExternalid" varchar)`,
    );
    await dataSource.query(
        `INSERT INTO product (id, "customFieldsExternalid") VALUES (1, 'erp-a'), (2, 'erp-b'), (3, 'erp-c')`,
    );
    const connection = createTestConnection(dataSource);
    const registry = new DiscountRegistryService(connection, numbering);
    const rules = new DiscountRuleService(connection, registry);
    apply = new DiscountGrantApplyService(connection, rules, registry);
    const requests = new DiscountGrantWorkRequestService(
        connection,
        accessScope,
        numbering,
        registry,
        { enqueue: async () => undefined } as never,
        { evaluate: async () => ({ findings: [], strongestConsequence: null }) } as never,
        { plan: async () => null } as never,
        {
            assertProducts: async () => undefined,
            assertPriceList: async () => undefined,
            approvalPercent: async () => null,
        } as never,
        { assertWithinCaps: async () => undefined } as never,
    );
    marketing = new MarketingActivityService(connection, numbering, requests, registry, {
        apply: async (_c: unknown, _k: unknown, input: object) => ({ ...input, template: null }),
    } as never);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE discount_grant_request, discount_registry_entry, discount_rule, discount_grant, marketing_activity, marketing_activity_mechanic RESTART IDENTITY CASCADE`,
    );
});

describe('marketing activity with a fixed price', () => {
    it('stores the price and the chosen products and writes one rule once however often it is approved', async () => {
        const view = await create({ fixedPrice: 900, productIds: ['1', '2'] });
        expect([view.kind, view.fixedPrice, view.fixedPriceProductIds, view.gift]).toEqual([
            'fixed-price',
            900,
            ['1', '2'],
            null,
        ]);
        await approveTwice();
        const rules = await stored();
        expect(rules).toHaveLength(1);
        expect(rules[0]).toMatchObject({ benefitType: 'fixed-price', fixedPrice: 900 });
        expect(await dataSource.getRepository(DiscountGrant).count()).toBe(1);
    });

    it('takes a product group instead of products', async () => {
        const view = await create({
            fixedPrice: 500,
            facetCode: 'brand',
            facetValueCode: 'brand-a',
        });
        expect([view.kind, view.fixedPrice, view.fixedPriceProductIds, view.productGroup]).toEqual([
            'fixed-price',
            500,
            null,
            'brand-a',
        ]);
    });

    it('refuses a price next to a percent, without products or a group, and a zero price, storing nothing', async () => {
        await expect(create({ fixedPrice: 900, percent: 5, productIds: ['1'] })).rejects.toThrow(
            /exactly one/,
        );
        await expect(create({ fixedPrice: 900 })).rejects.toThrow(/product group/);
        for (const fixedPrice of [0, -500, 2_147_483_648]) {
            await expect(create({ fixedPrice, productIds: ['1'] })).rejects.toThrow(
                /fixed price must be above zero/,
            );
        }
        const many = Array.from({ length: 101 }, (_, i) => String(i + 1));
        await expect(create({ fixedPrice: 900, productIds: many })).rejects.toThrow(/At most 100/);
        expect(await dataSource.getRepository(DiscountGrantRequest).count()).toBe(0);
        expect(await dataSource.getRepository(MarketingActivity).count()).toBe(0);
    });
});
