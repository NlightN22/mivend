import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountGrantDraftService } from '../../discount-grant-draft.service';
import type { DiscountGrantInput } from '../../discount-grant.types';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { DiscountRule } from '../../discount-rule.entity';
import { DiscountRuleService } from '../../discount-rule.service';
import { facetKey } from '../../order-aggregates';

const TYPE = 'price-type-wholesale';
const FACET = [{ facetCode: 'brand', valueCode: 'acme' }];
const NAMED = '1';
const OTHER = '2';
const CAP = 7;
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_special_terms_ladder');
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
const STEPS = [
    { threshold: 100, percent: 3 },
    { threshold: 500, percent: 5 },
    { threshold: 1000, percent: 7 },
];
const RULES = { requireOpenPeriod: true, requireCommitment: false, requireLevel: true };

let dataSource: DataSource;
let work: DiscountGrantWorkRequestService;
let drafts: DiscountGrantDraftService;
let apply: DiscountGrantApplyService;
let rules: DiscountRuleService;
let seq = 0;
const seenByCaps: Array<number | null> = [];

const accessScope = {
    getActorErpId: async () => 'manager-1',
    getActorAdministrator: async () => ({ id: '1', name: 'Manager One' }),
    getActorIdentity: async () => ({ roleCodes: ['manager'], branchId: null }),
} as never;
const numbering = { next: async () => String(1000 + ++seq) } as never;
const actor = {
    channel: { defaultCurrencyCode: 'RUB' },
    userHasPermissions: () => true,
} as unknown as RequestContext;

const aboveCap = (percent: number | null): void => {
    seenByCaps.push(percent);
    if (percent !== null && percent > CAP) throw new Error(`specialTerms.PERCENT_ABOVE_CAP:${CAP}`);
};

const terms = (over: Partial<DiscountGrantInput> = {}): DiscountGrantInput =>
    ({
        priceTypeCode: TYPE,
        facetCode: 'brand',
        facetValueCode: 'acme',
        ladder: { metric: 'weight', steps: STEPS },
        validFrom: day(-1).toISOString(),
        validTo: day(30).toISOString(),
        justification: 'volume agreement',
        commitmentLevel: 'none',
        counterpartyIds: [NAMED],
        ...over,
    }) as DiscountGrantInput;

const file = (
    over: Partial<DiscountGrantInput> = {},
): ReturnType<DiscountGrantWorkRequestService['create']> =>
    work.create(actor, terms(over), [NAMED], 'manager-1', undefined, RULES);

async function approve(): Promise<void> {
    const request = await dataSource
        .getRepository(DiscountGrantRequest)
        .findOneOrFail({ where: {}, order: { id: 'DESC' } });
    await apply.applyDecision(ctx, {
        requestId: Number(request.id),
        version: 1,
        outcome: 'approved' as const,
        comment: null,
    });
}

const best = (weight: number, counterparty: string): Promise<number | null> =>
    rules.getBestPercent(
        ctx,
        TYPE,
        FACET,
        new Date(),
        new Map([[facetKey('brand', 'acme'), weight]]),
        new Map(),
        counterparty,
    );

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
    const caps = {
        assertFilingWithinCaps: async (_c: unknown, input: DiscountGrantInput, a: number | null) =>
            aboveCap(a ?? input.percent),
        assertDraftWithinCaps: async (_c: unknown, input: DiscountGrantInput) =>
            aboveCap(
                input.percent ?? Math.max(0, ...(input.ladder?.steps ?? []).map(s => s.percent)),
            ),
    };
    const port = { enqueue: async () => undefined } as never;
    work = new DiscountGrantWorkRequestService(
        connection,
        accessScope,
        numbering,
        registry,
        port,
        { evaluate: async () => ({ findings: [], strongestConsequence: null }) } as never,
        { plan: async () => null } as never,
        {
            assertProducts: async () => undefined,
            assertPriceList: async () => undefined,
            approvalPercent: async () => null,
        } as never,
        caps as never,
    );
    vi.spyOn(work, 'assertParties').mockResolvedValue(undefined);
    drafts = new DiscountGrantDraftService(
        connection,
        accessScope,
        numbering,
        registry,
        port,
        work,
        { assertProducts: async () => undefined } as never,
        {
            apply: async (_c: unknown, _k: unknown, input: object) => ({
                ...input,
                template: null,
            }),
        } as never,
        caps as never,
        {} as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    seenByCaps.length = 0;
    await dataSource.query(
        `TRUNCATE counterparty, discount_grant_request, discount_registry_entry, discount_rule, discount_grant RESTART IDENTITY CASCADE`,
    );
    await dataSource.query(
        `INSERT INTO counterparty ("erpId", "legalName", "shortName") VALUES ('c-1', 'A', 'A'), ('c-2', 'B', 'B')`,
    );
});

const entryOf = (id: string | number): Promise<DiscountRegistryEntry> =>
    dataSource.getRepository(DiscountRegistryEntry).findOneByOrFail({ id: Number(id) });

describe('special terms with a threshold ladder', () => {
    it('files the top step as the percent, and the caps and the registry read it', async () => {
        const { request, entry } = await file();
        expect(request.payload).toMatchObject({
            percent: 7,
            ladder: { metric: 'weight', steps: STEPS },
        });
        expect(entry).toMatchObject({ percent: 7, benefitType: 'additional-discount' });
        expect((await entryOf(entry.id)).ladder).toMatchObject({ steps: STEPS });
        expect(seenByCaps).toEqual([7]);
    });

    it('refuses the top step above the cap and stores nothing', async () => {
        const high = [...STEPS.slice(0, 2), { threshold: 1000, percent: 8 }];
        await expect(file({ ladder: { metric: 'weight', steps: high } })).rejects.toThrow(
            /PERCENT_ABOVE_CAP:7/,
        );
        expect(await dataSource.getRepository(DiscountGrantRequest).count()).toBe(0);
        expect(await dataSource.getRepository(DiscountRegistryEntry).count()).toBe(0);
    });

    it('refuses steps together with a flat percent and for a fixed price', async () => {
        await expect(file({ percent: 5 })).rejects.toThrow(/not both/);
        await expect(
            file({ benefitType: 'fixed-price', fixedPrice: 100, currencyCode: 'RUB' }),
        ).rejects.toThrow(/Only a discount/);
        await expect(file({ benefitType: 'markup' })).rejects.toThrow(/Only a discount/);
        expect(await dataSource.getRepository(DiscountGrantRequest).count()).toBe(0);
    });

    it('writes one rule per step and one grant when the approval settles, scoped to the named customers', async () => {
        await file();
        await approve();

        const saved = await dataSource
            .getRepository(DiscountRule)
            .find({ order: { percent: 'ASC' } });
        expect(saved.map(r => [r.minWeightKg, r.percent])).toEqual([
            [100, 3],
            [500, 5],
            [1000, 7],
        ]);
        const top = saved[2];
        expect(saved.map(r => r.parentRuleId)).toEqual([Number(top.id), Number(top.id), null]);
        expect(await dataSource.getRepository(DiscountGrant).count()).toBe(1);

        expect(await best(99, NAMED)).toBeNull();
        expect(await best(120, NAMED)).toBe(3);
        expect(await best(999, NAMED)).toBe(5);
        expect(await best(1000, NAMED)).toBe(7);
        expect(await best(1000, OTHER)).toBeNull();
    });

    it('keeps the steps in a draft, takes the top step as its percent and refuses a high step', async () => {
        const saved = await drafts.save(actor, terms() as never);
        const entry = await entryOf(saved.id);
        expect(entry).toMatchObject({ status: 'draft', percent: 7 });
        expect(entry.ladder).toMatchObject({ steps: STEPS });
        const row = await dataSource.getRepository(DiscountGrantRequest).findOneByOrFail({});
        expect(row.draft?.ladder).toMatchObject({ steps: STEPS });

        const high = [{ threshold: 100, percent: 9 }];
        await expect(
            drafts.save(actor, terms({ ladder: { metric: 'weight', steps: high } }) as never),
        ).rejects.toThrow(/PERCENT_ABOVE_CAP:7/);
        await expect(drafts.save(actor, terms({ percent: 5 }) as never)).rejects.toThrow(
            /not both/,
        );
    });

    it('sends a draft with its steps once, as the same terms a direct filing would make', async () => {
        const saved = await drafts.save(actor, terms() as never);
        const sent = await drafts.submit(actor, saved.id, async () => undefined);
        const again = await drafts.submit(actor, saved.id, async () => undefined);
        expect(again).toEqual(sent);
        const row = await dataSource.getRepository(DiscountGrantRequest).findOneByOrFail({});
        expect(row).toMatchObject({ status: 'submitted', draft: null });
        expect(row.payload).toMatchObject({ percent: 7, ladder: { steps: STEPS } });
        const entry = await entryOf(sent.id);
        expect(entry).toMatchObject({ status: 'pending', percent: 7 });
        expect(entry.ladder).toMatchObject({ steps: STEPS });
        expect(await dataSource.getRepository(DiscountGrantRequest).count()).toBe(1);
    });
});
