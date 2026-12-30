import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DiscountGrantRequest } from '../../discount-grant-request.entity';
import { GrantBenefitService } from '../../grant-benefit.service';
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { GrantRequestPort } from '../../grant-request.port';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingActivityService } from '../../marketing-activity.service';
import type { CreateMarketingActivityInput } from '../../marketing-activity.types';

// A caller with the client read rights, which naming customers requires.
const ctx = { userHasPermissions: () => true } as unknown as RequestContext;

const ENTITIES = [
    Counterparty,
    Partner,
    PartnerCounterparty,
    DiscountGrantRequest,
    DiscountRegistryEntry,
    MarketingActivity,
    MarketingActivityMechanic,
];
const { schema, extra } = testSchemaOptions('marketing_activity');
const ALL_TYPES = ['price-type-wholesale', 'price-type-retail'];
const day = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString();

let dataSource: DataSource;
let service: MarketingActivityService;
let connection: ReturnType<typeof createTestConnection>;
let enqueued = 0;
let policy: { findings: unknown[]; strongestConsequence: string | null } = {
    findings: [],
    strongestConsequence: null,
};
let failEnqueue = false;
let visible: number[] | null = null;

const input = (over: Partial<CreateMarketingActivityInput> = {}): CreateMarketingActivityInput => ({
    title: 'Spring promotion',
    priceTypeCode: 'price-type-wholesale',
    facetCode: 'group',
    facetValueCode: 'group-a',
    percent: 7,
    periodFrom: day(-1),
    periodTo: day(60),
    counterpartyIds: [],
    justification: 'seasonal',
    ...over,
});
const count = async (table: string): Promise<number> =>
    Number((await dataSource.query(`SELECT count(*) FROM ${table}`))[0].count);
const titles = async (
    options: Parameters<MarketingActivityService['findAllPaginated']>[1],
): Promise<string[]> =>
    (await service.findAllPaginated(ctx, options, ALL_TYPES)).items.map(i => i.title);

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
    connection = createTestConnection(dataSource);
    let sequence = 1000;
    const numbering = { next: async () => String(++sequence) } as never;
    const port = new GrantRequestPort();
    port.register({
        enqueue: async () => {
            if (failEnqueue) throw new Error('outbox down');
            enqueued++;
        },
    });
    const grants = new DiscountGrantWorkRequestService(
        connection,
        {
            getActorErpId: async () => 'manager-1',
            getActorIdentity: async () => ({ roleCodes: ['manager'], branchId: null }),
            getActorAdministrator: async () => null,
            resolveCounterpartyScope: async () => ({ kind: visible ? 'own' : 'all' }),
            applyOwnCounterpartyFilter: (qb: SelectQueryBuilder<Counterparty>) =>
                qb.andWhere('c.id IN (:...visible)', { visible }),
        } as never,
        numbering,
        new DiscountRegistryService(connection, numbering),
        port,
        { evaluate: async () => policy } as never,
        { plan: async () => null } as never,
        new GrantBenefitService(connection, {} as never),
        { assertWithinCaps: async () => undefined } as never,
    );
    service = new MarketingActivityService(
        connection,
        numbering,
        grants,
        new DiscountRegistryService(connection, numbering),
        {
            apply: async (_c: unknown, _k: unknown, input: object) => ({
                ...input,
                template: null,
            }),
        } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    enqueued = 0;
    failEnqueue = false;
    visible = null;
    policy = { findings: [], strongestConsequence: null };
    await dataSource.query(
        `TRUNCATE marketing_activity, marketing_activity_mechanic, discount_grant_request, discount_registry_entry, counterparty, partner RESTART IDENTITY CASCADE`,
    );
    await dataSource.getRepository(Counterparty).save(
        ['cp-1', 'cp-2'].map(
            erpId =>
                new Counterparty({
                    erpId,
                    legalName: erpId,
                    shortName: erpId,
                    isActive: true,
                } as never),
        ),
    );
});

describe('MarketingActivityService.create', () => {
    it('files the grant request, its registry entry and the activity together, once', async () => {
        const view = await service.create(ctx, input({ counterpartyIds: ['1', '1', '2'] }));
        expect([await count('marketing_activity'), await count('discount_grant_request')]).toEqual([
            1, 1,
        ]);
        expect(await count('discount_registry_entry')).toBe(1);
        expect(enqueued).toBe(1);
        expect(view).toMatchObject({
            title: 'Spring promotion',
            kind: 'discount',
            status: 'pending',
            scope: 'customers',
            percent: 7,
            productGroup: 'group-a',
            publishedToClient: false,
            createdBy: 'manager-1',
        });
        expect(view.counterpartyIds).toEqual(['1', '2']);
        expect(view.number).toMatch(/^\d+$/);
    });

    it('saves the goal and budget and reads them back; both are optional', async () => {
        const view = await service.create(
            ctx,
            input({ goal: ' sales growth ', budget: 500_000_00 }),
        );
        expect(view).toMatchObject({ goal: 'sales growth', budget: 500_000_00 });
        expect(await service.findOne(ctx, view.id, ALL_TYPES)).toMatchObject({
            goal: 'sales growth',
            budget: 500_000_00,
        });
        const bare = await service.create(ctx, input({ title: 'Bare' }));
        expect(await service.findOne(ctx, bare.id, ALL_TYPES)).toMatchObject({
            goal: null,
            budget: null,
        });
        expect((await service.create(ctx, input({ budget: 0 }))).budget).toBe(0);
    });

    it('keeps the funding shares of an activity on its stored request, refuses a bad split, and stays null when absent', async () => {
        const view = await service.create(
            ctx,
            input({ fundingOwnPercent: 25, fundingSupplierPercent: 75 }),
        );
        expect(view).toMatchObject({ fundingOwnPercent: 25, fundingSupplierPercent: 75 });
        expect(await service.findOne(ctx, view.id, ALL_TYPES)).toMatchObject({
            fundingOwnPercent: 25,
            fundingSupplierPercent: 75,
        });
        const [stored] = await dataSource.query(
            `SELECT payload->>'fundingOwnPercent' AS own, payload->>'fundingSupplierPercent' AS supplier FROM discount_grant_request ORDER BY id DESC LIMIT 1`,
        );
        expect(stored).toEqual({ own: '25', supplier: '75' });
        const bare = await service.create(ctx, input({ title: 'No funding' }));
        expect(bare).toMatchObject({ fundingOwnPercent: null, fundingSupplierPercent: null });
        await expect(
            service.create(ctx, input({ fundingOwnPercent: 40, fundingSupplierPercent: 50 })),
        ).rejects.toThrow('specialTerms.FUNDING_INVALID');
    });

    it('no customers means all customers; no commitment is asked even when the policy blocks it', async () => {
        policy = { findings: [{}], strongestConsequence: 'block' };
        const view = await service.create(ctx, input());
        expect(view.scope).toBe('all');
        const [row] = await dataSource.query(
            `SELECT "contractCommitmentId" FROM discount_grant_request`,
        );
        expect(row.contractCommitmentId).toBeNull();
    });

    it('terms for named customers meet the special terms policy: refused under block, a reason under warn, a link or reason accepted', async () => {
        const named = input({ counterpartyIds: ['1'] });
        policy = { findings: [{}], strongestConsequence: 'block' };
        await expect(service.create(ctx, named)).rejects.toThrow(/commitment/);
        expect(await count('marketing_activity')).toBe(0);
        policy = { findings: [{}], strongestConsequence: 'warn' };
        await expect(service.create(ctx, named)).rejects.toThrow();
        expect(await count('marketing_activity')).toBe(0);
        const view = await service.create(
            ctx,
            input({
                counterpartyIds: ['1'],
                commitmentExceptionReason: 'Framework not signed yet',
            }),
        );
        expect(view.scope).toBe('customers');
        const [row] = await dataSource.query(
            `SELECT "commitmentExceptionReason" FROM discount_grant_request`,
        );
        expect(row.commitmentExceptionReason).toBe('Framework not signed yet');
    });

    it('with the commitment check off, named customers are filed as before', async () => {
        policy = { findings: [], strongestConsequence: null };
        expect((await service.create(ctx, input({ counterpartyIds: ['1', '2'] }))).scope).toBe(
            'customers',
        );
    });

    it.each([
        ['an empty title', { title: '  ' }],
        ['a goal over the limit', { goal: 'g'.repeat(301) }],
        ['a negative budget', { budget: -1 }],
        ['a fractional budget', { budget: 10.5 }],
        ['a percent above 100', { percent: 101 }],
        ['an ended period', { periodFrom: day(-30), periodTo: day(-10) }],
        ['an unknown customer', { counterpartyIds: ['999'] }],
    ])('refuses %s and stores nothing', async (_name, over) => {
        await expect(service.create(ctx, input(over))).rejects.toThrow();
        for (const table of [
            'marketing_activity',
            'discount_grant_request',
            'discount_registry_entry',
        ]) {
            expect(await count(table)).toBe(0);
        }
        expect(enqueued).toBe(0);
    });

    it('named customers must be visible to the caller and belong to the chosen partner', async () => {
        const partner = await dataSource
            .getRepository(Partner)
            .save(new Partner({ name: 'partner-a', number: '1001' } as never));
        await dataSource.getRepository(PartnerCounterparty).save({
            partnerId: Number(partner.id),
            counterpartyId: 1,
            validFrom: day(-10).slice(0, 10),
        });
        const partnerId = String(partner.id);
        await expect(
            service.create(ctx, input({ partnerId, counterpartyIds: ['1', '2'] })),
        ).rejects.toThrow(/belong to the chosen partner/);
        await expect(service.create(ctx, input({ partnerId }))).rejects.toThrow(/Pick/);
        visible = [2];
        await expect(service.create(ctx, input({ counterpartyIds: ['1'] }))).rejects.toThrow(
            /not visible/,
        );
        expect(await count('marketing_activity')).toBe(0);
        visible = null;
        const view = await service.create(ctx, input({ partnerId, counterpartyIds: ['1'] }));
        expect(view.counterpartyIds).toEqual(['1']);
    });

    it('rolls everything back when the approvals outbox refuses', async () => {
        failEnqueue = true;
        await expect(
            connection.withTransaction(ctx, txCtx => service.create(txCtx, input())),
        ).rejects.toThrow('outbox down');
        for (const table of [
            'marketing_activity',
            'discount_grant_request',
            'discount_registry_entry',
        ]) {
            expect(await count(table)).toBe(0);
        }
    });
});

describe('MarketingActivityService list and card', () => {
    beforeEach(async () => {
        await service.create(ctx, input({ title: 'Alpha', percent: 5, facetValueCode: 'group-a' }));
        await service.create(ctx, input({ title: 'Beta', percent: 15, facetValueCode: 'group-b' }));
        await service.create(
            ctx,
            input({
                title: 'Gamma',
                percent: 10,
                priceTypeCode: 'price-type-retail',
                periodTo: day(5),
            }),
        );
        await dataSource.query(
            `UPDATE discount_registry_entry SET status = 'materialized' WHERE "percent" IN (10, 15)`,
        );
    });

    it('derives the status from the registry entry and the period', async () => {
        const page = await service.findAllPaginated(ctx, { sort: { percent: 'ASC' } }, ALL_TYPES);
        expect(page.items.map(i => [i.title, i.status])).toEqual([
            ['Alpha', 'pending'],
            ['Gamma', 'expiring-soon'],
            ['Beta', 'active'],
        ]);
    });

    it('filters by the derived status, in the option and in the filter', async () => {
        expect(await titles({ status: 'active' })).toEqual(['Beta']);
        expect(
            await titles({ filter: { status: { in: ['pending', 'expiring-soon'] } } }),
        ).toHaveLength(2);
        expect(
            (await service.findAllPaginated(ctx, { take: 0, status: 'pending' }, ALL_TYPES))
                .totalItems,
        ).toBe(1);
    });

    it('sorts by a joined column across pages', async () => {
        const first = await service.findAllPaginated(
            ctx,
            { take: 2, skip: 0, sort: { percent: 'DESC' } },
            ALL_TYPES,
        );
        const second = await service.findAllPaginated(
            ctx,
            { take: 2, skip: 2, sort: { percent: 'DESC' } },
            ALL_TYPES,
        );
        expect([...first.items, ...second.items].map(i => i.title)).toEqual([
            'Beta',
            'Gamma',
            'Alpha',
        ]);
        expect(first.totalItems).toBe(3);
    });

    it('filters by product group and percent, and searches the title, number and group', async () => {
        expect(await titles({ filter: { productGroup: { eq: 'group-b' } } })).toEqual(['Beta']);
        expect(await titles({ filter: { percent: { gt: 6 } } })).toHaveLength(2);
        expect(await titles({ search: 'alph' })).toEqual(['Alpha']);
        expect(await titles({ search: 'group-b' })).toEqual(['Beta']);
    });

    it('filters and sorts by budget and goal; hostile text is a value', async () => {
        await dataSource.query(
            `UPDATE marketing_activity SET budget = CASE title WHEN 'Alpha' THEN 100 WHEN 'Beta' THEN 900 END, goal = CASE title WHEN 'Alpha' THEN 'sales growth' END`,
        );
        expect(await titles({ filter: { budget: { gt: 500 } } })).toEqual(['Beta']);
        expect(await titles({ filter: { budget: { between: { start: 50, end: 150 } } } })).toEqual([
            'Alpha',
        ]);
        expect(await titles({ filter: { budget: { isNull: true } } })).toEqual(['Gamma']);
        expect(await titles({ filter: { goal: { contains: 'growth' } } })).toEqual(['Alpha']);
        expect(await titles({ sort: { budget: 'DESC' }, filter: { budget: { gte: 0 } } })).toEqual([
            'Beta',
            'Alpha',
        ]);
        expect(
            await titles({
                filter: { goal: { contains: "'; DROP TABLE marketing_activity; --" } },
            }),
        ).toEqual([]);
        await expect(titles({ filter: { budget: { gt: 'x' } } as never })).rejects.toThrow();
        expect(await count('marketing_activity')).toBe(3);
    });

    it('refuses a field outside the whitelist and treats hostile text as a value', async () => {
        await expect(titles({ filter: { createdBy: { eq: 'x' } } as never })).rejects.toThrow();
        await expect(titles({ sort: { grantRequestId: 'ASC' } as never })).rejects.toThrow();
        expect(await titles({ search: "'; DROP TABLE marketing_activity; --" })).toEqual([]);
        expect(await count('marketing_activity')).toBe(3);
    });

    it('hides activities of price types the viewer cannot see, in the list and the card', async () => {
        const visible = ['price-type-wholesale'];
        const page = await service.findAllPaginated(ctx, {}, visible);
        expect(page.items.map(i => i.title).sort()).toEqual(['Alpha', 'Beta']);
        const [{ id }] = await dataSource.query(
            `SELECT a.id FROM marketing_activity a WHERE a.title = 'Gamma'`,
        );
        expect(await service.findOne(ctx, id, visible)).toBeNull();
        expect(await service.findOne(ctx, id, ALL_TYPES)).toMatchObject({ title: 'Gamma' });
        expect(await service.findOne(ctx, id, [])).toBeNull();
        expect(await service.findOne(ctx, 'not-a-number', ALL_TYPES)).toBeNull();
    });
});
