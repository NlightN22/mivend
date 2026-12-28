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
import { DiscountGrantRequest } from '../../discount-grant-request.entity';
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountRule } from '../../discount-rule.entity';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { RebateProgram } from '@mivend/plugin-rebate';
import { MarketingActivityRebateService } from '../../marketing-activity-rebate.service';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { MarketingActivityService } from '../../marketing-activity.service';

const ctx = Object.assign(Object.create(testRequestContext), {
    channel: { defaultCurrencyCode: 'RUB' },
    userHasPermissions: () => true,
}) as typeof testRequestContext;
const TYPE = 'price-type-wholesale';
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const { schema, extra } = testSchemaOptions('price_entry_marketing_rebate');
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
    RebateProgram,
];

let dataSource: DataSource;
let marketing: MarketingActivityService;
let rebates: MarketingActivityRebateService;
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
    rebates = new MarketingActivityRebateService(connection, marketing);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE discount_grant_request, discount_registry_entry, discount_rule, discount_grant, marketing_activity, marketing_activity_mechanic, rebate_program RESTART IDENTITY CASCADE`,
    );
});

let programSeq = 0;
const program = (over: Partial<RebateProgram> = {}) =>
    dataSource.getRepository(RebateProgram).save(
        new RebateProgram({
            number: String(5000 + ++programSeq),
            status: 'draft',
            templateUuid: '00000000-0000-4000-8000-000000000001',
            templateVersion: 1,
            currency: 'RUB',
            periodFrom: day(2).toISOString().slice(0, 10),
            periodTo: day(20).toISOString().slice(0, 10),
            settlementInterval: 'quarter',
            metric: 'turnover',
            budgetPolicy: 'none',
            scale: [{ threshold: 1000, ratePercent: 1 }],
            ...over,
        } as never),
    );
const activity = () => create({ percent: 5, facetCode: 'brand', facetValueCode: 'brand-a' });

describe('mass rebate program inside a marketing activity', () => {
    it('links a program inside the activity period, shows it and unlinks it', async () => {
        const view = await activity();
        const p = await program();
        const linked = await rebates.setProgram(ctx, view.id, p.uuid, [TYPE]);
        expect(linked.rebateProgram).toMatchObject({
            uuid: p.uuid,
            number: p.number,
            status: 'draft',
        });
        const again = await rebates.setProgram(ctx, view.id, p.uuid, [TYPE]);
        expect(again.rebateProgram?.uuid).toBe(p.uuid);
        const cleared = await rebates.setProgram(ctx, view.id, null, [TYPE]);
        expect(cleared.rebateProgram).toBeNull();
    });

    it('refuses a program outside the period, an ended one, one of another activity and an unknown one', async () => {
        const first = await activity();
        const second = await activity();
        const early = await program({ periodFrom: day(-10).toISOString().slice(0, 10) });
        await expect(rebates.setProgram(ctx, first.id, early.uuid, [TYPE])).rejects.toThrow(
            /within the activity/,
        );
        const ended = await program({ status: 'ended' });
        await expect(rebates.setProgram(ctx, first.id, ended.uuid, [TYPE])).rejects.toThrow(
            /has ended/,
        );
        const own = await program();
        await rebates.setProgram(ctx, first.id, own.uuid, [TYPE]);
        await expect(rebates.setProgram(ctx, second.id, own.uuid, [TYPE])).rejects.toThrow(
            /another activity/,
        );
        await expect(
            rebates.setProgram(ctx, first.id, '00000000-0000-4000-8000-0000000000ff', [TYPE]),
        ).rejects.toThrow();
    });

    it('refuses to link a program to a stopped activity but lets it be unlinked', async () => {
        const view = await activity();
        const p = await program();
        await rebates.setProgram(ctx, view.id, p.uuid, [TYPE]);
        await dataSource.query(
            `UPDATE discount_registry_entry SET status = 'materialized', "stoppedAt" = now()`,
        );
        await expect(rebates.setProgram(ctx, view.id, p.uuid, [TYPE])).rejects.toThrow(
            /stopped activity/,
        );
        expect((await rebates.setProgram(ctx, view.id, null, [TYPE])).rebateProgram).toBeNull();
    });

    it('needs the right to manage programs', async () => {
        const view = await activity();
        const p = await program();
        const denied = Object.assign(Object.create(ctx), { userHasPermissions: () => false });
        await expect(rebates.setProgram(denied, view.id, p.uuid, [TYPE])).rejects.toThrow(
            /right to manage programs/,
        );
    });
});
