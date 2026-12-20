import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type Order, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { LookupMemo } from '../../lookup-memo';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { BUDGET_ORDER_KEY, budgetExcludedRuleIds } from '../../marketing-budget-exclusion';
import { MarketingBudgetService } from '../../marketing-budget.service';

const ENTITIES = [DiscountRegistryEntry, MarketingActivity, MarketingBudgetConsumption];
const { schema, extra } = testSchemaOptions('marketing_budget');
const RULE = 'portal-rule-1';
const ctx = { copy: () => ctx } as unknown as RequestContext;

let dataSource: DataSource;
let connection: ReturnType<typeof createTestConnection>;
let service: MarketingBudgetService;
let notices: number[] = [];
let repriced: number[] = [];

const order = (id: number, state = 'AddingItems'): Order =>
    ({
        id,
        state,
        customFields: {},
        lines: [{ id: id * 10, quantity: 1, listPriceIncludesTax: true, taxRate: 20 }],
    }) as unknown as Order;

// Every order takes 72 gross, 60 without VAT.
const traceFor = async (_ctx: RequestContext, o: Order): Promise<Map<string, unknown>> =>
    new Map([
        [String(o.lines[0].id), { basePrice: 1000, customerPrice: 928, winner: { ruleId: RULE } }],
    ]);

async function seed(budget: number | null): Promise<void> {
    const entry = await dataSource
        .getRepository(DiscountRegistryEntry)
        .save(new DiscountRegistryEntry({ number: '1', ruleErpId: RULE, status: 'materialized' }));
    await dataSource.getRepository(MarketingActivity).save(
        new MarketingActivity({
            number: '7001',
            title: 'Promotion',
            budget,
            periodFrom: new Date(),
            periodTo: new Date(Date.now() + 86_400_000),
            scope: 'all',
            grantRequestId: '1',
            registryEntryId: Number(entry.id),
            createdBy: 'manager-1',
        }),
    );
}

const rows = async (): Promise<Array<[number, number, string]>> =>
    (
        await dataSource
            .getRepository(MarketingBudgetConsumption)
            .find({ order: { orderId: 'ASC' } })
    ).map(r => [r.orderId, r.amount, r.status]);

const excluded = async (o: Order | null): Promise<string[]> => {
    const memo = new LookupMemo();
    if (o) memo.set(BUDGET_ORDER_KEY, o);
    const set = await budgetExcludedRuleIds(connection, ctx, [`${RULE}:step-1`, 'erp-rule'], memo);
    return [...set];
};

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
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
    service = new MarketingBudgetService(
        connection,
        {
            applyPriceAdjustments: async (_c: unknown, o: Order) => {
                repriced.push(Number(o.id));
            },
        } as never,
        { traceFor, forget: () => undefined } as never,
        {
            exhausted: async (_c: unknown, _a: unknown, consumed: number) => {
                notices.push(consumed);
            },
        } as never,
        new DiscountRegistryService(connection, {} as never),
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    notices = [];
    repriced = [];
    await dataSource.query(
        'TRUNCATE marketing_budget_consumption, marketing_activity, discount_registry_entry RESTART IDENTITY CASCADE',
    );
});

describe('marketing activity budget', () => {
    it('books the discount without VAT once per order, however often it is confirmed', async () => {
        await seed(200);
        await service.confirm(ctx, order(1));
        await service.confirm(ctx, order(1));
        expect(await rows()).toEqual([[1, 60, 'reserved']]);
        expect(notices).toEqual([]);
        expect(repriced).toEqual([]);
    });

    it('never overdraws on concurrent confirmations, takes the activity off the loser and notifies once', async () => {
        await seed(100);
        await Promise.all([1, 2, 3, 4].map(id => service.confirm(ctx, order(id))));
        const booked = await rows();
        expect(booked.filter(r => r[2] === 'reserved')).toHaveLength(1);
        expect(booked.filter(r => r[2] === 'refused')).toHaveLength(3);
        expect(repriced).toHaveLength(3);
        expect(notices).toEqual([60]);
        const loser = booked.find(r => r[2] === 'refused')![0];
        expect(await excluded(order(loser, 'ArrangingPayment'))).toEqual([`${RULE}:step-1`]);
    });

    it('keeps the activity on the order that spent the budget and hides it from new ones', async () => {
        await seed(60);
        await service.confirm(ctx, order(1));
        expect(notices).toEqual([60]);
        expect(await excluded(order(1, 'PaymentAuthorized'))).toEqual([]);
        expect(await excluded(order(2))).toEqual([`${RULE}:step-1`]);
        expect(await excluded(null)).toEqual([`${RULE}:step-1`]);
    });

    it('gives the amount back on cancellation and on return to the cart, idempotently', async () => {
        await seed(60);
        await service.confirm(ctx, order(1));
        await service.release(ctx, 1);
        await service.release(ctx, 1);
        expect(await rows()).toEqual([[1, 60, 'released']]);
        expect(await excluded(order(2))).toEqual([]);
        await service.confirm(ctx, order(2));
        await service.forget(ctx, 2);
        expect(await excluded(order(3))).toEqual([]);
        expect(notices).toEqual([60]);
    });

    it('books nothing for an activity without a budget', async () => {
        await seed(null);
        await service.confirm(ctx, order(1));
        expect(await rows()).toEqual([]);
        expect(await excluded(null)).toEqual([]);
    });
});
