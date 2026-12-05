import { describe, expect, it, Mock, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderLineEditGuard } from '../../order-line-edit.guard';
import { OrderLineEditService } from '../../order-line-edit.service';
import { OrderLineStockSyncService } from '../../order-line-stock-sync.service';

const ctx = { activeUserId: 'admin-1' } as unknown as RequestContext;

interface Setup {
    erpStatus?: string | null;
    erpOrderId?: string | null;
    activeReservation?: boolean;
    settledPayments?: number;
    isExternal?: boolean;
    multiple?: number;
    lines?: Array<{ id: string; quantity: number }>;
    fitting?: Record<string, number>;
    submission?: 'none' | 'pending' | 'sent';
    skipped?: boolean;
    state?: string;
    notAllocated?: boolean;
    locations?: string;
}
interface BuildResult {
    order: {
        id: string;
        state: string;
        active: boolean;
        customerId: string;
        lines: {
            productVariantId: string;
            productVariant: { sku: string };
            customFields: { organizationId: number };
            id: string;
            quantity: number;
        }[];
        customFields: { erpStatus: string | null; erpOrderId: string | null; isExternal: boolean };
    };
    service: OrderLineEditService;
    guard: OrderLineEditGuard;
    statuses: { dictionary: () => Promise<{ get: () => null }> };
    stock: {
        createAllocationsForOrderLines: Mock<() => Promise<never[]>>;
        createReleasesForOrderLines: Mock<() => Promise<never[]>>;
    };
    released: Mock<() => Promise<number>>;
    skipPending: Mock<() => Promise<boolean>>;
    editHook: Mock<() => Promise<undefined>>;
    orderChecks: { run: Mock<() => Promise<undefined>> };
    orderService: {
        findOne: () => Promise<{
            id: string;
            state: string;
            active: boolean;
            customerId: string;
            lines: {
                productVariantId: string;
                productVariant: { sku: string };
                customFields: { organizationId: number };
                id: string;
                quantity: number;
            }[];
            customFields: {
                erpStatus: string | null;
                erpOrderId: string | null;
                isExternal: boolean;
            };
        }>;
        applyPriceAdjustments: Mock<
            () => Promise<{
                id: string;
                state: string;
                active: boolean;
                customerId: string;
                lines: {
                    productVariantId: string;
                    productVariant: { sku: string };
                    customFields: { organizationId: number };
                    id: string;
                    quantity: number;
                }[];
                customFields: {
                    erpStatus: string | null;
                    erpOrderId: string | null;
                    isExternal: boolean;
                };
            }>
        >;
    };
    history: { createHistoryEntryForOrder: Mock<() => Promise<undefined>> };
    eventBus: { publish: Mock };
    saved: unknown[];
    removed: unknown[];
    lines: {
        productVariantId: string;
        productVariant: { sku: string };
        customFields: { organizationId: number };
        id: string;
        quantity: number;
    }[];
}

function build(setup: Setup = {}): BuildResult {
    const lines = (setup.lines ?? [{ id: '1', quantity: 10 }]).map(l => ({
        ...l,
        productVariantId: 'v' + l.id,
        productVariant: { sku: 'sku-' + l.id },
        customFields: { organizationId: 7 },
    }));
    const order = {
        id: '5',
        state: setup.state ?? 'PaymentAuthorized',
        active: false,
        customerId: 'c1',
        lines,
        customFields: {
            erpStatus: setup.erpStatus ?? null,
            erpOrderId: setup.erpOrderId ?? null,
            isExternal: setup.isExternal ?? false,
        },
    };
    const saved: unknown[] = [];
    const removed: unknown[] = [];
    const repo = (entity: {
        name: string;
    }): {
        createQueryBuilder: () => Record<string, () => unknown>;
        query: (
            sql: string,
            params: unknown[],
        ) => Promise<{ type: string; total: string; locations: string }[] | undefined>;
        count: () => Promise<number>;
        save: (rows: unknown) => Promise<unknown>;
        remove: (row: unknown) => Promise<void>;
    } => ({
        createQueryBuilder: () => {
            const qb: Record<string, () => unknown> = {
                setLock: () => qb,
                where: () => qb,
                select: () => qb,
                getOne: async () => ({}),
            };
            return qb;
        },
        query: async (sql: string, params: unknown[]) => {
            if (!sql.startsWith('SELECT')) return undefined;
            if (setup.notAllocated) return [];
            const line = lines.find(l => l.id === params[0]);
            return [
                {
                    type: 'ALLOCATION',
                    total: String(line?.quantity ?? 0),
                    locations: setup.locations ?? '1',
                },
            ];
        },
        count: async () => setup.settledPayments ?? 0,
        save: async (rows: unknown) => {
            saved.push({ entity: entity.name, rows });
            return rows;
        },
        remove: async (row: unknown) => {
            removed.push(row);
            (row as { id?: unknown }).id = undefined;
        },
    });
    const connection = {
        getRepository: (_c: unknown, entity: { name: string }) => repo(entity),
        withTransaction: async (c: unknown, work: (x: unknown) => unknown) => work(c),
    };
    const qb = {
        alias: 'o',
        andWhere: () => qb,
        getOne: async () => order,
    };
    const released = vi.fn(async () => 1);
    const skipPending = vi.fn(async () => setup.skipped ?? true);
    const editHook = vi.fn(async () => undefined);
    const orderChecks = { run: vi.fn(async () => undefined) };
    const orderService = {
        findOne: async () => order,
        applyPriceAdjustments: vi.fn(async () => order),
    };
    const history = { createHistoryEntryForOrder: vi.fn(async () => undefined) };
    const eventBus = { publish: vi.fn() };
    const statuses = { dictionary: async () => ({ get: () => null }) };
    const guard = new OrderLineEditGuard(
        statuses as never,
        {
            releaseReservations: released,
            findForOrder: async () =>
                setup.activeReservation ? [{ status: 'active' }] : [{ status: 'released' }],
        } as never,
        {
            get: () => ({
                submissionState: async () => setup.submission ?? 'none',
                skipPendingSubmission: skipPending,
            }),
        } as never,
        {} as never,
    );
    const stock = {
        createAllocationsForOrderLines: vi.fn(async () => []),
        createReleasesForOrderLines: vi.fn(async () => []),
    };
    const service = new OrderLineEditService(
        connection as never,
        { buildVisibleOrdersQuery: async () => qb } as never,
        guard,
        orderService as never,
        history as never,
        eventBus as never,
        {
            requiredMultiple: async () => setup.multiple ?? 1,
            requiredMultiples: async (_c: unknown, variants: Array<{ id: unknown }>) =>
                new Map(variants.map(v => [String(v.id), setup.multiple ?? 1])),
        } as never,
        {
            get: () => ({
                forOrder: async () =>
                    lines.map(l => ({
                        lineId: l.id,
                        needed: l.quantity,
                        available: setup.fitting?.[l.id] ?? l.quantity,
                        fitting: setup.fitting?.[l.id] ?? l.quantity,
                        limitedBy: 'warehouse',
                        warehouses: [],
                        organizations: [],
                    })),
            }),
        } as never,
        orderChecks as never,
        { afterLinesEdited: editHook } as never,
        new OrderLineStockSyncService(connection as never, stock as never),
    );
    return {
        order,
        service,
        guard,
        statuses,
        stock,
        released,
        skipPending,
        editHook,
        orderChecks,
        orderService,
        history,
        eventBus,
        saved,
        removed,
        lines,
    };
}

describe('OrderLineEditService', () => {
    it('changes a quantity, recomputes prices and the on-edit checks, records history', async () => {
        const t = build();
        await t.service.setQuantity(ctx, '5', '1', 4);
        expect(t.lines[0].quantity).toBe(4);
        expect(t.orderService.applyPriceAdjustments).toHaveBeenCalled();
        expect(t.orderChecks.run).toHaveBeenCalledWith(expect.anything(), '5', 'on-edit');
        expect(t.history.createHistoryEntryForOrder).toHaveBeenCalled();
        expect(t.eventBus.publish).toHaveBeenCalledTimes(1);
    });

    it('rejects a quantity that breaks the pack multiple', async () => {
        const t = build({ multiple: 5 });
        await expect(t.service.setQuantity(ctx, '5', '1', 7)).rejects.toThrow(/multiples of 5/);
        expect(t.orderChecks.run).not.toHaveBeenCalled();
    });

    it.each([
        ['an order from the ERP', { isExternal: true }, /managed there/],
        ['an order already sent to the ERP', { submission: 'sent' }, /already sent/],
    ])('refuses to edit %s', async (_name, setup, message) => {
        const t = build(setup as Setup);
        await expect(t.service.setQuantity(ctx, '5', '1', 4)).rejects.toThrow(message);
        expect(t.lines[0].quantity).toBe(10);
    });

    it('allows an edit after payment was received', async () => {
        const t = build({ settledPayments: 1 });
        await t.service.setQuantity(ctx, '5', '1', 4);
        expect(t.lines[0].quantity).toBe(4);
    });

    it('releases an active reservation, skips the unsent confirmation and notifies the edit hook', async () => {
        const t = build({ activeReservation: true, submission: 'pending' });
        await t.service.setQuantity(ctx, '5', '1', 4);
        expect(t.skipPending).toHaveBeenCalled();
        expect(t.released).toHaveBeenCalled();
        expect(t.editHook).toHaveBeenCalledWith(expect.anything(), '5');
    });

    it('refuses when the pending confirmation was sent meanwhile', async () => {
        const t = build({ activeReservation: true, submission: 'pending', skipped: false });
        await expect(t.service.setQuantity(ctx, '5', '1', 4)).rejects.toThrow(/already sent/);
        expect(t.released).not.toHaveBeenCalled();
    });

    it('refuses to edit an order the ERP has registered', async () => {
        const t = build({ erpOrderId: 'erp-1' });
        await expect(t.service.setQuantity(ctx, '5', '1', 4)).rejects.toThrow(/already sent/);
        expect(t.eventBus.publish).not.toHaveBeenCalled();
        expect(t.editHook).not.toHaveBeenCalled();
    });

    it('refuses once the warehouse has started', async () => {
        const t = build({ erpStatus: 'picking' });
        (t.guard as unknown as { statuses: unknown }).statuses = {
            dictionary: async () => ({
                get: () => ({ shipped: false, warehouseStarted: true, rejected: false }),
            }),
        };
        await expect(t.service.setQuantity(ctx, '5', '1', 4)).rejects.toThrow(/warehouse/);
    });

    it('keeps Vendure allocation in step: more allocates, less releases, removal releases and drops the line', async () => {
        const up = build({ state: 'PaymentSettled' });
        await up.service.setQuantity(ctx, '5', '1', 14);
        expect(up.stock.createAllocationsForOrderLines).toHaveBeenCalledWith(expect.anything(), [
            { orderLineId: '1', quantity: 4 },
        ]);
        const down = build({ state: 'PaymentSettled' });
        await down.service.setQuantity(ctx, '5', '1', 3);
        expect(down.stock.createReleasesForOrderLines).toHaveBeenCalledWith(expect.anything(), [
            { orderLineId: '1', quantity: 7 },
        ]);
        const gone = build({
            lines: [
                { id: '1', quantity: 2 },
                { id: '2', quantity: 3 },
            ],
        });
        await gone.service.removeLine(ctx, '5', '1');
        expect(gone.stock.createReleasesForOrderLines).toHaveBeenCalledWith(expect.anything(), [
            { orderLineId: '1', quantity: 2 },
        ]);
        expect(gone.removed).toHaveLength(1);
    });

    it('leaves Vendure stock alone for a line that was never allocated', async () => {
        const t = build({
            notAllocated: true,
            lines: [
                { id: '1', quantity: 2 },
                { id: '2', quantity: 3 },
            ],
        });
        await t.service.setQuantity(ctx, '5', '1', 1);
        await t.service.removeLine(ctx, '5', '2');
        expect(t.stock.createAllocationsForOrderLines).not.toHaveBeenCalled();
        expect(t.stock.createReleasesForOrderLines).not.toHaveBeenCalled();
    });

    it('refuses to adjust a line allocated across several stock locations instead of miscounting', async () => {
        const t = build({ locations: '2' });
        await expect(t.service.setQuantity(ctx, '5', '1', 4)).rejects.toThrow(
            /several stock locations/,
        );
        expect(t.lines[0].quantity).toBe(10);
        expect(t.stock.createReleasesForOrderLines).not.toHaveBeenCalled();
    });

    it('refuses to edit an order that is still a cart', async () => {
        const t = build();
        (t.order as { active: boolean }).active = true;
        await expect(t.service.setQuantity(ctx, '5', '1', 4)).rejects.toThrow(/not placed yet/);
        expect(t.stock.createAllocationsForOrderLines).not.toHaveBeenCalled();
    });

    it('rejects a quantity above the limit', async () => {
        await expect(build().service.setQuantity(ctx, '5', '1', 2_000_000)).rejects.toThrow(
            /from 1 to/,
        );
    });

    it('splitting an order already within stock is a no-op: no release, no history', async () => {
        const t = build({ activeReservation: true });
        await expect(t.service.splitByStock(ctx, '5')).resolves.toEqual([]);
        expect(t.released).not.toHaveBeenCalled();
        expect(t.history.createHistoryEntryForOrder).not.toHaveBeenCalled();
    });

    it('releasing for an edit sends the ERP nothing but the local release (no cancel request)', async () => {
        const t = build({ activeReservation: true, submission: 'sent', erpStatus: 'rejected' });
        (t.guard as unknown as { statuses: unknown }).statuses = {
            dictionary: async () => ({
                get: () => ({ shipped: false, warehouseStarted: false, rejected: true }),
            }),
        };
        await t.service.setQuantity(ctx, '5', '1', 4);
        expect(t.released).toHaveBeenCalledTimes(1);
        expect(t.skipPending).not.toHaveBeenCalled();
    });

    it('refuses to remove the last line', async () => {
        const t = build();
        await expect(t.service.removeLine(ctx, '5', '1')).rejects.toThrow(/without lines/);
    });

    it('removes one of several lines', async () => {
        const t = build({
            lines: [
                { id: '1', quantity: 2 },
                { id: '2', quantity: 3 },
            ],
        });
        await t.service.removeLine(ctx, '5', '1');
        expect(t.removed).toHaveLength(1);
    });

    it('recomputes prices without the removed line, whose id the ORM has cleared', async () => {
        const t = build({
            lines: [
                { id: '1', quantity: 2 },
                { id: '2', quantity: 3 },
            ],
        });
        await t.service.removeLine(ctx, '5', '1');
        const [, , passed] = t.orderService.applyPriceAdjustments.mock.calls[0] as unknown as [
            unknown,
            unknown,
            Array<{ id: unknown }>,
        ];
        expect(passed.map(l => l.id)).toEqual(['2']);
        expect(t.order.lines.map(l => l.id)).toEqual(['2']);
    });

    it('splits short lines, records shortfall, drops a line nothing fits for', async () => {
        const t = build({
            lines: [
                { id: '1', quantity: 10 },
                { id: '2', quantity: 6 },
                { id: '3', quantity: 4 },
            ],
            fitting: { '1': 4, '2': 0, '3': 4 },
        });
        const outcomes = await t.service.splitByStock(ctx, '5');
        expect(outcomes).toEqual([
            { lineId: '1', requested: 10, kept: 4, shortfall: 6 },
            { lineId: '2', requested: 6, kept: 0, shortfall: 6 },
        ]);
        const shortfalls = t.saved.find(
            s => (s as { entity: string }).entity === 'OrderLineShortfall',
        ) as {
            rows: Array<{ shortfallQuantity: number; administratorId: string }>;
        };
        expect(shortfalls.rows.map(r => r.shortfallQuantity)).toEqual([6, 6]);
        expect(shortfalls.rows[0].administratorId).toBe('admin-1');
        expect(t.removed).toHaveLength(1);
    });

    it('refuses a split when every line is covered or nothing would remain', async () => {
        await expect(build().service.splitByStock(ctx, '5')).resolves.toEqual([]);
        const t = build({ fitting: { '1': 0 } });
        await expect(t.service.splitByStock(ctx, '5')).rejects.toThrow(/without lines/);
    });
});
