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
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingBudgetConsumption } from '../../marketing-budget-consumption.entity';
import { BUDGET_ORDER_KEY, budgetExcludedRuleIds } from '../../marketing-budget-exclusion';
import { OrderLinesEditBudgetAdapter } from '../../order-lines-edit-budget.adapter';
import { MarketingBudgetService } from '../../marketing-budget.service';

const ENTITIES = [
    DiscountRegistryEntry,
    MarketingActivity,
    MarketingActivityMechanic,
    MarketingBudgetConsumption,
];
const { schema, extra } = testSchemaOptions('marketing_budget');
const RULE = 'portal-rule-1';
const RULE_B = 'portal-rule-2';
const ctx = { copy: () => ctx } as unknown as RequestContext;

let dataSource: DataSource;
let connection: ReturnType<typeof createTestConnection>;
let service: MarketingBudgetService;
let notices: number[] = [];
let repriced: number[] = [];
let active: string[] = [];

// Two activities on one line: A takes 72 gross (60 without VAT), B 36 gross (30).
const RULES = [
    { rule: RULE, price: 928 },
    { rule: RULE_B, price: 964 },
];

const order = (id: number, state = 'AddingItems'): Order =>
    ({
        id,
        state,
        customFields: {},
        totalWithTax: 928,
        lines: [{ id: id * 10, quantity: 1, listPriceIncludesTax: true, taxRate: 20 }],
    }) as unknown as Order;

// The best rule the real exclusion leaves the order, as price resolution would pick it.
async function winner(
    c: RequestContext,
    o: Order,
    memo: LookupMemo,
): Promise<{ rule?: string; price: number }> {
    const ids = RULES.map(r => r.rule);
    const hidden = await budgetExcludedRuleIds(connection, c, ids, memo);
    return RULES.find(r => active.includes(r.rule) && !hidden.has(r.rule)) ?? { price: 1000 };
}

const traceFor = async (
    c: RequestContext,
    o: Order,
    memo: LookupMemo,
): Promise<Map<string, unknown>> => {
    const { rule, price } = await winner(c, o, memo);
    const trace = { basePrice: 1000, customerPrice: price, winner: rule ? { ruleId: rule } : null };
    return new Map([[String(o.lines[0].id), trace]]);
};

const reprice = async (c: RequestContext, o: Order): Promise<void> => {
    const memo = new LookupMemo();
    memo.set(BUDGET_ORDER_KEY, o);
    (o as { totalWithTax: number }).totalWithTax = (await winner(c, o, memo)).price;
    repriced.push(Number(o.id));
};

// The transition as core runs it: check, then book unless the check refused, in one transaction.
const confirm = (o: Order): Promise<boolean> =>
    connection.withTransaction({} as RequestContext, async txCtx => {
        const dearer = await service.check(txCtx, o);
        if (!dearer) await service.book(txCtx, o);
        return dearer;
    });

async function seed(budget: number | null, rule = RULE, number = '7001'): Promise<void> {
    const entry = await dataSource
        .getRepository(DiscountRegistryEntry)
        .save(new DiscountRegistryEntry({ number, ruleErpId: rule, status: 'materialized' }));
    const activity = await dataSource.getRepository(MarketingActivity).save(
        new MarketingActivity({
            number,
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
    await dataSource.getRepository(MarketingActivityMechanic).save(
        new MarketingActivityMechanic({
            activityId: Number(activity.id),
            registryEntryId: Number(entry.id),
            position: 0,
        }),
    );
    active.push(rule);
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
    // As TransactionalConnection does, every transaction context can be copied.
    const base = createTestConnection(dataSource);
    connection = {
        getRepository: base.getRepository.bind(base),
        withTransaction: (c: RequestContext, work: (tx: RequestContext) => Promise<unknown>) =>
            base.withTransaction(c, tx => work(Object.assign(tx, { copy: () => tx }))),
    } as unknown as typeof base;
    service = new MarketingBudgetService(
        connection,
        {
            applyPriceAdjustments: (c: RequestContext, o: Order) => reprice(c, o),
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
    active = [];
    await dataSource.query(
        'TRUNCATE marketing_budget_consumption, marketing_activity, marketing_activity_mechanic, discount_registry_entry RESTART IDENTITY CASCADE',
    );
});

describe('staff line edit of a confirmed order', () => {
    const edited = (o: Order | null, captured: string[] = []): OrderLinesEditBudgetAdapter =>
        new OrderLinesEditBudgetAdapter(
            { register: () => undefined } as never,
            { findOne: async () => o } as never,
            service,
            { capture: async (_c: unknown, id: string) => void captured.push(id) } as never,
        );

    it('books what the edited order now takes and keeps within the budget', async () => {
        await seed(100);
        const first = order(1, 'PaymentAuthorized');
        const second = order(2, 'PaymentAuthorized');
        const captured: string[] = [];
        active = [];
        await edited(first, captured).afterLinesEdited({} as RequestContext, '1');
        expect(await rows()).toEqual([]);
        active = [RULE];
        await edited(first, captured).afterLinesEdited({} as RequestContext, '1');
        await edited(first, captured).afterLinesEdited({} as RequestContext, '1');
        expect(await rows()).toEqual([[1, 60, 'reserved']]);
        await edited(second, captured).afterLinesEdited({} as RequestContext, '2');
        expect((await rows()).map(r => [r[0], r[2]])).toEqual([
            [1, 'reserved'],
            [2, 'refused'],
        ]);
        expect(second.totalWithTax).toBe(1000);
        expect(captured).toEqual(['1', '1', '1', '2']);
    });

    it('refuses an edit of an order that does not exist', async () => {
        await expect(edited(null).afterLinesEdited({} as RequestContext, '9')).rejects.toThrow(
            /Order not found/,
        );
    });
});

describe('marketing activity budget', () => {
    it('measures a repriced placed order anew: gives back what was lost, books what takes over', async () => {
        await seed(200);
        await seed(100, RULE_B, '7002');
        const placed = order(1);
        await confirm(placed);
        (placed as { state: string }).state = 'PaymentAuthorized';

        active = [];
        await service.rebook({} as RequestContext, placed);
        expect(await rows()).toEqual([]);

        active = [RULE_B];
        await service.rebook({} as RequestContext, placed);
        await service.rebook({} as RequestContext, placed);
        expect(await rows()).toEqual([[1, 30, 'reserved']]);
        expect(repriced).toEqual([]);
    });

    it('takes a replacing activity off a repriced order when its budget cannot hold it', async () => {
        await seed(200);
        await seed(10, RULE_B, '7002');
        const placed = order(1);
        await confirm(placed);
        (placed as { state: string }).state = 'PaymentAuthorized';

        active = [RULE_B];
        await service.rebook({} as RequestContext, placed);
        expect(await rows()).toEqual([[1, 30, 'refused']]);
        expect(placed.totalWithTax).toBe(1000);
    });

    it('books the discount without VAT once per order, however often it is confirmed', async () => {
        await seed(200);
        expect(await confirm(order(1))).toBe(false);
        expect(await confirm(order(1))).toBe(false);
        expect(await rows()).toEqual([[1, 60, 'reserved']]);
        expect(notices).toEqual([]);
        expect(repriced).toEqual([]);
    });

    it('never overdraws on concurrent confirmations, refuses the dearer orders and notifies once', async () => {
        await seed(100);
        const dearer = await Promise.all([1, 2, 3, 4].map(id => confirm(order(id))));
        expect(dearer.filter(Boolean)).toHaveLength(3);
        const booked = await rows();
        expect(booked.filter(r => r[2] === 'reserved')).toHaveLength(1);
        expect(booked.filter(r => r[2] === 'refused')).toHaveLength(3);
        expect(notices).toEqual([60]);
    });

    it('refuses a confirmation that got dearer once, then confirms the recalculated cart', async () => {
        await seed(50);
        const cart = order(1);
        expect(await confirm(cart)).toBe(true);
        expect(cart.totalWithTax).toBe(1000);
        expect(await rows()).toEqual([[1, 60, 'refused']]);
        expect(await excluded(cart)).toEqual([`${RULE}:step-1`]);
        expect(await confirm(cart)).toBe(false);
        expect(await rows()).toEqual([[1, 60, 'refused']]);
    });

    it('holds every mechanic of one activity to one budget and takes them all off when it does not fit', async () => {
        await seed(50);
        const second = await dataSource.getRepository(DiscountRegistryEntry).save(
            new DiscountRegistryEntry({
                number: '7002',
                ruleErpId: RULE_B,
                status: 'materialized',
            }),
        );
        await dataSource.getRepository(MarketingActivityMechanic).save(
            new MarketingActivityMechanic({
                activityId: 1,
                registryEntryId: Number(second.id),
                position: 1,
            }),
        );
        active.push(RULE_B);
        const cart = order(1);
        expect(await confirm(cart)).toBe(true);
        // The refused activity leaves no mechanic of its own to take over.
        expect(cart.totalWithTax).toBe(1000);
        expect(await rows()).toEqual([[1, 60, 'refused']]);
    });

    it('books the activity that takes over from a refused one', async () => {
        await seed(50);
        await seed(30, RULE_B, '7002');
        const cart = order(1);
        expect(await confirm(cart)).toBe(true);
        expect(cart.totalWithTax).toBe(964);
        expect(await confirm(cart)).toBe(false);
        const booked = (await rows()).map(r => [r[1], r[2]]);
        expect(booked.sort()).toEqual([
            [30, 'reserved'],
            [60, 'refused'],
        ]);
    });

    it('takes off both activities when neither fits', async () => {
        await seed(50);
        await seed(10, RULE_B, '7002');
        const cart = order(1);
        expect(await confirm(cart)).toBe(true);
        expect(cart.totalWithTax).toBe(1000);
        expect((await rows()).map(r => r[2])).toEqual(['refused', 'refused']);
    });

    it('keeps the activity on the order that spent the budget and hides it from new ones', async () => {
        await seed(60);
        await confirm(order(1));
        expect(notices).toEqual([60]);
        expect(await excluded(order(1, 'PaymentAuthorized'))).toEqual([]);
        expect(await excluded(order(2))).toEqual([`${RULE}:step-1`]);
        expect(await excluded(null)).toEqual([`${RULE}:step-1`]);
    });

    it('gives the amount back on cancellation and on return to the cart, idempotently', async () => {
        await seed(60);
        await confirm(order(1));
        await service.release(ctx, 1);
        await service.release(ctx, 1);
        expect(await rows()).toEqual([[1, 60, 'released']]);
        expect(await excluded(order(2))).toEqual([]);
        await confirm(order(2));
        await service.forget(ctx, 2);
        expect(await excluded(order(3))).toEqual([]);
        expect(notices).toEqual([60]);
    });

    it('books nothing for an activity without a budget or for a synced replica', async () => {
        await seed(null);
        await confirm(order(1));
        await seed(10, RULE_B, '7002');
        const replica = order(2);
        (replica.customFields as { sourceOrderId?: string }).sourceOrderId = 'origin-1';
        expect(await confirm(replica)).toBe(false);
        expect(await rows()).toEqual([]);
    });
});
