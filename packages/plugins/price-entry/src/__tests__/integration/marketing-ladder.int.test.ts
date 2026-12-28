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
import { PriceTraceCollector } from '../../price-trace';

const TYPE = 'price-type-wholesale';
const ALLOWED = [TYPE];
const CUSTOMER = '1';
const FACET = [{ facetCode: 'brand', valueCode: 'acme' }];
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_marketing_ladder');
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

const create = (metric = 'weight', steps = STEPS) =>
    marketing.create(metric === 'amount' ? channelCtx : ctx, {
        title: 'Autumn ladder',
        priceTypeCode: TYPE,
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

const best = (weight: number, trace?: PriceTraceCollector) =>
    rules.getBestPercent(
        ctx,
        TYPE,
        FACET,
        new Date(),
        new Map([[facetKey('brand', 'acme'), weight]]),
        new Map(),
        CUSTOMER,
        undefined,
        trace,
    );
const tiers = async (counterparty: string | null = CUSTOMER) =>
    (await rules.getTiers(ctx, TYPE, FACET, new Date(), counterparty)).map(t => t.percent);
const storedRules = () =>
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

describe('marketing activity with a threshold ladder', () => {
    it('writes one rule per step and one grant, once, when the approval settles', async () => {
        const activity = await create();
        expect([activity.kind, activity.percent]).toEqual(['ladder', 10]);
        expect(activity.ladder).toMatchObject({ metric: 'weight', steps: STEPS });
        expect(await storedRules()).toHaveLength(0);

        await approve();

        const saved = await storedRules();
        expect(saved.map(r => [r.minWeightKg, r.percent])).toEqual([
            [100, 3],
            [500, 5],
            [1000, 10],
        ]);
        const top = saved[2];
        expect(saved.map(r => r.parentRuleId)).toEqual([Number(top.id), Number(top.id), null]);
        const grants = await dataSource.getRepository(DiscountGrant).find();
        expect(grants.map(g => g.discountRuleId)).toEqual([String(top.id)]);
    });

    it('applies the highest reached step and traces what is missing for the next one', async () => {
        await create();
        await approve();
        expect(await best(99)).toBeNull();
        expect(await best(100)).toBe(3);
        expect(await best(999)).toBe(5);
        expect(await best(1000)).toBe(10);

        const trace = new PriceTraceCollector();
        await best(120, trace);
        const unmet = trace.candidates.filter(c => !c.applicable);
        expect(unmet.map(c => [c.reason, c.have, c.need])).toEqual(
            expect.arrayContaining([
                ['threshold-not-reached', 120, 500],
                ['threshold-not-reached', 120, 1000],
            ]),
        );
    });

    it('takes an amount ladder in minor units', async () => {
        await create('amount', [{ threshold: 500000, percent: 4 }]);
        await approve();
        const amounts = (value: number) =>
            rules.getBestPercent(
                ctx,
                TYPE,
                FACET,
                new Date(),
                new Map(),
                new Map([[facetKey('brand', 'acme'), value]]),
                CUSTOMER,
            );
        expect(await amounts(499999)).toBeNull();
        expect(await amounts(500000)).toBe(4);
    });

    it('offers the rungs to customers only while the activity is published', async () => {
        const activity = await create();
        await approve();
        expect(await tiers()).toEqual([]);
        await marketing.setPublished(ctx, activity.id, true, ALLOWED);
        expect(await tiers()).toEqual([3, 5, 10]);
        expect(await tiers(null)).toEqual([]);
        await marketing.setPublished(ctx, activity.id, false, ALLOWED);
        expect(await tiers()).toEqual([]);
    });

    it('ends every step on stop, also against a concurrent stop and publication', async () => {
        const activity = await create();
        await approve();

        const [first, second] = await Promise.all([
            stop.stop(ctx, activity.registryEntryId, 'closed', ALLOWED),
            stop.stop(ctx, activity.registryEntryId, 'again', ALLOWED),
            marketing.setPublished(ctx, activity.id, true, ALLOWED),
        ]);

        expect(first.stoppedAt).toEqual(second.stoppedAt);
        const ends = (await storedRules()).map(r => r.validTo!.getTime());
        expect(ends).toEqual(Array(3).fill(first.stoppedAt!.getTime()));
        expect(await best(5000)).toBeNull();
        expect(await tiers()).toEqual([]);
    });

    it('stores nothing for steps that do not rise', async () => {
        await expect(
            create('weight', [
                { threshold: 100, percent: 5 },
                { threshold: 200, percent: 5 },
            ]),
        ).rejects.toThrow(/ladder.INVALID PERCENT/);
        expect(await dataSource.getRepository(DiscountGrantRequest).count()).toBe(0);
        expect(await dataSource.getRepository(MarketingActivity).count()).toBe(0);
    });
});
