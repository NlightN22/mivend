import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, RequestContext } from '@vendure/core';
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
import { DiscountGrantStopService } from '../../discount-grant-stop.service';
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountRule } from '../../discount-rule.entity';
import { DiscountRuleService } from '../../discount-rule.service';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { MarketingActivityService } from '../../marketing-activity.service';
import { facetKey } from '../../order-aggregates';
import { documentRuleErpId } from '../../ladder-rules';

const TYPE = 'price-type-wholesale';
const CUSTOMER = '1';
const FACET = [{ facetCode: 'brand', valueCode: 'acme' }];
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_multi_type');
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
let stop: DiscountGrantStopService;
let rules: DiscountRuleService;
let seq = 0;

const accessScope = {
    getActorErpId: async () => 'manager-1',
    getActorAdministrator: async () => ({ id: '1', name: 'Manager One' }),
} as never;
const numbering = { next: async () => String(1000 + ++seq) } as never;

const STEPS = [
    { threshold: 100, percent: 3 },
    { threshold: 500, percent: 5 },
    { threshold: 1000, percent: 10 },
];

const channelCtx = { channel: { defaultCurrencyCode: 'RUB' } } as unknown as RequestContext;

const create = (
    metric = 'weight',
    steps = STEPS,
    priceTypeCodes?: string[],
): ReturnType<MarketingActivityService['create']> =>
    marketing.create(metric === 'amount' ? channelCtx : ctx, {
        title: 'Autumn ladder',
        priceTypeCode: TYPE,
        priceTypeCodes,
        facetCode: 'brand',
        facetValueCode: 'acme',
        ladder: { metric, steps },
        periodFrom: day(-1).toISOString(),
        periodTo: day(30).toISOString(),
        justification: 'season',
    });

async function approve(): Promise<void> {
    const request = await dataSource
        .getRepository(DiscountGrantRequest)
        .findOneOrFail({ where: {}, order: { id: 'DESC' } });
    const decision = {
        requestId: Number(request.id),
        version: 1,
        outcome: 'approved' as const,
        comment: null,
    };
    await Promise.all([apply.applyDecision(ctx, decision), apply.applyDecision(ctx, decision)]);
}

const best = (type: string, weight: number): Promise<number | null> =>
    rules.getBestPercent(
        ctx,
        type,
        FACET,
        new Date(),
        new Map([[facetKey('brand', 'acme'), weight]]),
        new Map(),
        CUSTOMER,
    );
const storedRules = (): Promise<DiscountRule[]> =>
    dataSource.getRepository(DiscountRule).find({ order: { percent: 'ASC' } });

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
    const connection = createTestConnection(dataSource);
    const registry = new DiscountRegistryService(connection, numbering);
    rules = new DiscountRuleService(connection, registry);
    apply = new DiscountGrantApplyService(connection, rules, registry);
    stop = new DiscountGrantStopService(connection, accessScope, registry, apply);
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

const RETAIL = 'price-type-retail';
const VIP = 'price-type-vip';
const OTHER = 'price-type-other';
const ALL = [TYPE, RETAIL, VIP];

describe('an activity filed for several price types', () => {
    it('writes one rule set and one grant per type, the first keeping the document rule id', async () => {
        await create('weight', STEPS, ALL);
        await approve();

        const saved = await storedRules();
        expect(saved).toHaveLength(9);
        for (const type of ALL) {
            const own = saved.filter(r => r.priceTypeCode === type);
            expect(own.map(r => [r.minWeightKg, r.percent])).toEqual([
                [100, 3],
                [500, 5],
                [1000, 10],
            ]);
            const top = own[2];
            expect(own.map(r => r.parentRuleId)).toEqual([Number(top.id), Number(top.id), null]);
        }
        const document = saved.find(r => r.priceTypeCode === TYPE && r.percent === 10)!.erpId;
        expect(document).toMatch(/^portal-[^:]+$/);
        expect(saved.find(r => r.priceTypeCode === RETAIL && r.percent === 10)!.erpId).toBe(
            `${document}:type-${RETAIL}`,
        );
        expect(saved.find(r => r.priceTypeCode === VIP && r.percent === 3)!.erpId).toBe(
            `${document}:type-${VIP}:step-1`,
        );
        expect(new Set(saved.map(r => documentRuleErpId(r.erpId)))).toEqual(new Set([document]));
        const grants = await dataSource.getRepository(DiscountGrant).find();
        expect(grants).toHaveLength(3);
        const tops = saved.filter(r => r.percent === 10).map(r => String(r.id));
        expect(grants.map(g => g.discountRuleId).sort()).toEqual(tops.sort());
    });

    it('prices each type with its own rules and gives a type outside the list nothing', async () => {
        await create('weight', STEPS, ALL);
        await approve();
        for (const type of ALL) {
            expect(await best(type, 99)).toBeNull();
            expect(await best(type, 600)).toBe(5);
            expect(await best(type, 1000)).toBe(10);
        }
        expect(await best(OTHER, 1000)).toBeNull();
    });

    it('stops every type at once: all rules and grants end, the approved period stays', async () => {
        const activity = await create('weight', STEPS, ALL);
        await approve();
        await stop.stop(ctx, activity.registryEntryId, 'season closed', ALL);
        for (const type of ALL) expect(await best(type, 1000)).toBeNull();
        const now = Date.now();
        const saved = await storedRules();
        expect(saved.every(r => r.validTo!.getTime() <= now)).toBe(true);
        const grants = await dataSource.getRepository(DiscountGrant).find();
        expect(grants).toHaveLength(3);
        expect(grants.every(g => g.validTo.getTime() <= now)).toBe(true);
    });

    it('is the old single-type document when no extra type is named', async () => {
        await create('weight', STEPS, [TYPE]);
        await approve();
        const saved = await storedRules();
        expect(saved).toHaveLength(3);
        expect(new Set(saved.map(r => r.priceTypeCode))).toEqual(new Set([TYPE]));
        expect(saved.find(r => r.percent === 10)!.erpId).toMatch(/^portal-[^:]+$/);
        expect(await dataSource.getRepository(DiscountGrant).count()).toBe(1);
    });
});
