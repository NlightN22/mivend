import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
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

const TYPE = 'price-type-wholesale';
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_marketing_quantity');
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

const GIFT = { triggerProductId: '1', triggerQuantity: 10, giftProductId: '2', giftQuantity: 2 };
const PARTS = [
    { productId: '1', quantity: 2 },
    { productId: '2', quantity: 3 },
    { productId: '3', quantity: 1 },
];
const BUNDLE = { percent: 7, parts: PARTS };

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

describe('marketing activity with a gift or a bundle', () => {
    it('stores the kind and the mechanic, a gift as 100 percent', async () => {
        const gift = await create({ gift: GIFT });
        expect([gift.kind, gift.percent, gift.gift, gift.bundle]).toEqual([
            'gift',
            100,
            { ...GIFT, type: 'gift' },
            null,
        ]);
        const bundle = await create({ bundle: BUNDLE });
        expect([bundle.kind, bundle.percent, bundle.bundle]).toEqual([
            'bundle',
            7,
            { ...BUNDLE, type: 'bundle' },
        ]);
        expect(await dataSource.getRepository(MarketingActivity).count()).toBe(2);
    });

    it('refuses a percent next to a gift and a bundle with a repeated product, storing nothing', async () => {
        await expect(create({ gift: GIFT, percent: 5 })).rejects.toThrow(/exactly one/);
        const repeated = { percent: 5, parts: [PARTS[0], PARTS[0]] };
        await expect(create({ bundle: repeated })).rejects.toThrow(/duplicate/);
        expect(await dataSource.getRepository(DiscountGrantRequest).count()).toBe(0);
        expect(await dataSource.getRepository(MarketingActivity).count()).toBe(0);
    });

    it('writes the gift rule once however often the approval is applied', async () => {
        await create({ gift: GIFT });
        await approveTwice();
        const rules = await stored();
        expect(rules).toHaveLength(1);
        expect(rules[0]).toMatchObject({
            benefitType: 'gift',
            percent: 100,
            triggerProductErpId: 'erp-a',
            triggerQuantity: 10,
            giftProductErpId: 'erp-b',
            giftQuantity: 2,
        });
        expect(await dataSource.getRepository(DiscountGrant).count()).toBe(1);
    });

    it('writes one bundle rule per part once, the others pointing at the first', async () => {
        await create({ bundle: BUNDLE });
        await approveTwice();
        const rules = await stored();
        const root = rules.find(r => !r.erpId.includes(':part-'))!;
        expect(rules.map(r => r.triggerProductErpId).sort()).toEqual(['erp-a', 'erp-b', 'erp-c']);
        expect(rules.filter(r => r.erpId.includes(':part-')).map(r => r.erpId.slice(-7))).toEqual([
            ':part-2',
            ':part-3',
        ]);
        expect(rules.map(r => r.parentRuleId)).toEqual([null, Number(root.id), Number(root.id)]);
        expect(rules.every(r => r.benefitType === 'bundle' && r.percent === 7)).toBe(true);
        expect(await dataSource.getRepository(DiscountGrant).count()).toBe(1);
    });
});
