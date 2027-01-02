import { beforeEach, describe, it, expect, vi, Mock } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { StockStreamHandler } from '../../handlers/stock.handler';
import { isWarehouseTombstoned } from '../../handlers/warehouse-tombstone.query';
import { MissingDependencyError } from '../../types';
import { InboundOutcome } from '../../handlers/inbound-stream-handler';

vi.mock('../../handlers/warehouse-tombstone.query', () => ({ isWarehouseTombstoned: vi.fn() }));

function createConnection(
    rows: Array<Record<string, unknown> | undefined>,
    stockLevelSave = vi.fn(),
): {
    getRepository: () => { update: typeof stockLevelSave; query: () => Promise<unknown[]> };
} {
    let call = 0;
    const query = async (): Promise<unknown[]> => {
        const row = rows[call];
        call += 1;
        return row ? [row] : [];
    };
    return { getRepository: () => ({ update: stockLevelSave, query }) };
}

describe('StockStreamHandler', () => {
    const ctx = {} as RequestContext;
    beforeEach(() => vi.mocked(isWarehouseTombstoned).mockResolvedValue(false));

    it('skips when productId/warehouseId is missing', async () => {
        const warehouseService = { findByErpId: vi.fn() };
        const stockLevelService = { getStockLevel: vi.fn(), updateStockOnHandForLocation: vi.fn() };
        const handler = new StockStreamHandler(
            createConnection([]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', { productId: '', quantity: 5 });

        expect(warehouseService.findByErpId).not.toHaveBeenCalled();
    });

    // Proto3 double: an absent `quantity` key means 0, not malformed; do not treat it as missing.
    // Treating it as NaN/missing silently dropped whole stock events.
    it('applies a stock event with an absent quantity as an explicit 0, not a malformed-payload skip', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi.fn().mockResolvedValue({ id: 'level-1', stockOnHand: 5 }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', { productId: 'prod-1', warehouseId: 'wh-1' });

        expect(warehouseService.findByErpId).toHaveBeenCalled();
        expect(stockLevelService.updateStockOnHandForLocation).toHaveBeenCalledWith(
            ctx,
            'variant-1',
            'loc-1',
            -5,
        );
    });

    it('ignores stock for a warehouse that only arrived as a processed deletion tombstone', async () => {
        vi.mocked(isWarehouseTombstoned).mockResolvedValue(true);
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue(null) };
        const stockLevelService = { getStockLevel: vi.fn(), updateStockOnHandForLocation: vi.fn() };
        const handler = new StockStreamHandler(
            createConnection([]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await expect(
            handler.apply(ctx, 'stock-1', {
                productId: 'prod-1',
                warehouseId: 'wh-1',
                quantity: 5,
            }),
        ).resolves.toEqual({ kind: 'noop', reason: expect.any(String) });
        expect(stockLevelService.getStockLevel).not.toHaveBeenCalled();
    });

    it('still retries stock for a warehouse with no event at all', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue(null) };
        const handler = new StockStreamHandler(
            createConnection([]) as never,
            warehouseService as never,
            {} as never,
        );

        await expect(
            handler.apply(ctx, 'stock-1', {
                productId: 'prod-1',
                warehouseId: 'wh-1',
                quantity: 5,
            }),
        ).rejects.toBeInstanceOf(MissingDependencyError);
    });

    it('skips a deleted stock event without writing', async () => {
        const warehouseService = { findByErpId: vi.fn() };
        const stockLevelService = { getStockLevel: vi.fn(), updateStockOnHandForLocation: vi.fn() };
        const handler = new StockStreamHandler(
            createConnection([]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 5,
            isDeleted: true,
        });

        expect(warehouseService.findByErpId).not.toHaveBeenCalled();
    });

    it('throws MissingDependencyError when no Warehouse is found for warehouseId (issue #96: retry, not silent drop)', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue(null) };
        const stockLevelService = { getStockLevel: vi.fn(), updateStockOnHandForLocation: vi.fn() };
        const handler = new StockStreamHandler(
            createConnection([]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await expect(
            handler.apply(ctx, 'stock-1', {
                productId: 'prod-1',
                warehouseId: 'wh-missing',
                quantity: 5,
            }),
        ).rejects.toThrow(MissingDependencyError);
        expect(stockLevelService.getStockLevel).not.toHaveBeenCalled();
    });

    it('throws MissingDependencyError when no StockLocation matches the warehouse yet', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = { getStockLevel: vi.fn(), updateStockOnHandForLocation: vi.fn() };
        const handler = new StockStreamHandler(
            createConnection([]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await expect(
            handler.apply(ctx, 'stock-1', {
                productId: 'prod-1',
                warehouseId: 'wh-1',
                quantity: 5,
            }),
        ).rejects.toThrow(MissingDependencyError);
        expect(stockLevelService.getStockLevel).not.toHaveBeenCalled();
    });

    it('throws MissingDependencyError when no variant matches the productId', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = { getStockLevel: vi.fn(), updateStockOnHandForLocation: vi.fn() };
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, undefined]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await expect(
            handler.apply(ctx, 'stock-1', {
                productId: 'prod-missing',
                warehouseId: 'wh-1',
                quantity: 5,
            }),
        ).rejects.toThrow(MissingDependencyError);
        expect(stockLevelService.getStockLevel).not.toHaveBeenCalled();
    });

    it('writes the delta between quantity and the current stockOnHand for the resolved location', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi.fn().mockResolvedValue({ id: 'level-1', stockOnHand: 3 }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 12,
            reservedQuantity: 2,
            availableQuantity: 10,
        });

        expect(stockLevelService.updateStockOnHandForLocation).toHaveBeenCalledWith(
            ctx,
            'variant-1',
            'loc-1',
            9,
        );
    });

    it('persists erpAvailableQuantity onto StockLevel.customFields (issue #72)', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi
                .fn()
                .mockResolvedValue({ id: 'level-1', stockOnHand: 12, customFields: {} }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const stockLevelSave = vi.fn();
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], stockLevelSave) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 12,
            availableQuantity: 10,
        });

        expect(stockLevelSave).toHaveBeenCalledWith(
            { id: 'level-1' },
            { customFields: { erpAvailableQuantity: 10 } },
        );
    });

    it('rounds fractional quantities down so availability is never overstated (#157)', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi
                .fn()
                .mockResolvedValue({ id: 'level-1', stockOnHand: 0, customFields: {} }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const stockLevelSave = vi.fn();
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], stockLevelSave) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 1.95,
            availableQuantity: 0.6,
        });

        expect(stockLevelService.updateStockOnHandForLocation).toHaveBeenCalledWith(
            ctx,
            'variant-1',
            'loc-1',
            1,
        );
        expect(stockLevelSave).toHaveBeenCalledWith(
            { id: 'level-1' },
            { customFields: { erpAvailableQuantity: 0 } },
        );
    });

    it('floors a negative fraction away from zero, the same safe direction (#157)', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi
                .fn()
                .mockResolvedValue({ id: 'level-1', stockOnHand: 0, customFields: {} }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const stockLevelSave = vi.fn();
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], stockLevelSave) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: -0.4,
            availableQuantity: -0.4,
        });

        expect(stockLevelService.updateStockOnHandForLocation).toHaveBeenCalledWith(
            ctx,
            'variant-1',
            'loc-1',
            -1,
        );
        expect(stockLevelSave).toHaveBeenCalledWith(
            { id: 'level-1' },
            { customFields: { erpAvailableQuantity: -1 } },
        );
    });

    it('does not touch StockLevel when erpAvailableQuantity is already up to date', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi.fn().mockResolvedValue({
                id: 'level-1',
                stockOnHand: 12,
                customFields: { erpAvailableQuantity: 10 },
            }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const stockLevelSave = vi.fn();
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], stockLevelSave) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 12,
            availableQuantity: 10,
        });

        expect(stockLevelSave).not.toHaveBeenCalled();
    });

    // Proto3 non-optional double: zero is omitted from the payload.
    // Absent available_quantity means zero available, not missing data.
    it('treats an absent availableQuantity as an explicit 0, not "no data" (proto3 zero-value omission)', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi
                .fn()
                .mockResolvedValue({ id: 'level-1', stockOnHand: 12, customFields: {} }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const stockLevelSave = vi.fn();
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], stockLevelSave) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 12,
        });

        expect(stockLevelSave).toHaveBeenCalledWith(
            { id: 'level-1' },
            { customFields: { erpAvailableQuantity: 0 } },
        );
    });

    it('does not touch StockLevel when erpAvailableQuantity is already 0 and availableQuantity is absent', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi.fn().mockResolvedValue({
                id: 'level-1',
                stockOnHand: 12,
                customFields: { erpAvailableQuantity: 0 },
            }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const stockLevelSave = vi.fn();
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], stockLevelSave) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 12,
        });

        expect(stockLevelSave).not.toHaveBeenCalled();
    });

    it('does not write when the reported quantity already matches stockOnHand', async () => {
        const warehouseService = { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const stockLevelService = {
            getStockLevel: vi.fn().mockResolvedValue({ stockOnHand: 12 }),
            updateStockOnHandForLocation: vi.fn(),
        };
        const handler = new StockStreamHandler(
            createConnection([{ id: 'loc-1' }, { id: 'variant-1' }]) as never,
            warehouseService as never,
            stockLevelService as never,
        );

        await handler.apply(ctx, 'stock-1', {
            productId: 'prod-1',
            warehouseId: 'wh-1',
            quantity: 12,
        });

        expect(stockLevelService.updateStockOnHandForLocation).not.toHaveBeenCalled();
    });

    describe('stockOnHand and erpAvailableQuantity are both preserved (issue #70 follow-up, #157)', () => {
        // Stateful fake of one StockLevel row: update() touches only the given columns, like SQL.
        interface SetupResult {
            row: { id: string; stockOnHand: number; erp: number | undefined };
            run: (payload: Record<string, unknown>) => Promise<InboundOutcome>;
            update: Mock;
        }

        function setup(initial: { stockOnHand: number; erp?: number }): SetupResult {
            const row = { id: 'level-1', stockOnHand: initial.stockOnHand, erp: initial.erp };
            const stockLevelService = {
                getStockLevel: vi.fn().mockImplementation(async () => ({
                    id: row.id,
                    stockOnHand: row.stockOnHand,
                    customFields: { erpAvailableQuantity: row.erp },
                })),
                updateStockOnHandForLocation: vi
                    .fn()
                    .mockImplementation(async (...a: unknown[]) => {
                        row.stockOnHand += a[3] as number;
                    }),
            };
            const update = vi
                .fn()
                .mockImplementation(async (_w: unknown, v: Record<string, never>) => {
                    row.erp = (
                        v.customFields as { erpAvailableQuantity: number }
                    ).erpAvailableQuantity;
                });
            const run = (payload: Record<string, unknown>): Promise<InboundOutcome> =>
                new StockStreamHandler(
                    createConnection([{ id: 'loc-1' }, { id: 'variant-1' }], update) as never,
                    { findByErpId: vi.fn().mockResolvedValue({ id: 'w1' }) } as never,
                    stockLevelService as never,
                ).apply(ctx, 'stock-1', { productId: 'p', warehouseId: 'w', ...payload });
            return { row, run, update };
        }

        it('first event with quantity > 0 and a changed availableQuantity keeps both values', async () => {
            const { row, run } = setup({ stockOnHand: 0 });
            await run({ quantity: 2, availableQuantity: 2 });
            expect(row).toMatchObject({ stockOnHand: 2, erp: 2 });
        });

        it('re-delivery of the same event is idempotent', async () => {
            const { row, run, update } = setup({ stockOnHand: 0 });
            await run({ quantity: 2, availableQuantity: 2 });
            await run({ quantity: 2, availableQuantity: 2 });
            expect(row).toMatchObject({ stockOnHand: 2, erp: 2 });
            expect(update).toHaveBeenCalledTimes(1);
        });

        it('an availableQuantity-only change leaves stockOnHand untouched', async () => {
            const { row, run } = setup({ stockOnHand: 5, erp: 5 });
            await run({ quantity: 5, availableQuantity: 3 });
            expect(row).toMatchObject({ stockOnHand: 5, erp: 3 });
        });
    });
});
