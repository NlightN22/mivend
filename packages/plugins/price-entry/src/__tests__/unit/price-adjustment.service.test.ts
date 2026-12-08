import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EntityNotFoundError, ForbiddenError } from '@vendure/core';
import type { OrderService, RequestContext, TransactionalConnection } from '@vendure/core';

import { PriceAdjustmentService } from '../../price-adjustment.service';
import type { AccessScopeService } from '@mivend/plugin-access-control';
import type { ChecksService } from '@mivend/plugin-checks';
import { DEFAULT_ROLES } from '@mivend/plugin-access-control';
const floorFinding = {
    checkCode: 'manager.price-adjustment-floor',
    consequence: 'require-approval',
};

function mockCtx(permissions: string[]): RequestContext {
    return {
        userHasPermissions: (p: string[]) => p.some(x => permissions.includes(x)),
    } as unknown as RequestContext;
}

describe('PriceAdjustmentService', () => {
    let orderLineRepo: {
        findOneOrFail: ReturnType<typeof vi.fn>;
        findOne: ReturnType<typeof vi.fn>;
    };
    let orderService: { adjustOrderLine: ReturnType<typeof vi.fn> };
    let checks: { evaluate: ReturnType<typeof vi.fn> };
    let lineEdit: { edit: ReturnType<typeof vi.fn>; assertEditableNow: ReturnType<typeof vi.fn> };
    let service: PriceAdjustmentService;
    let visibleOrders: string[];

    beforeEach(() => {
        orderLineRepo = {
            findOne: vi.fn(async () => null),
            findOneOrFail: vi.fn(async () => ({
                id: 'line-1',
                quantity: 2,
                productVariant: { id: 'variant-1' },
            })),
        };
        const connection = { getRepository: () => orderLineRepo };
        orderService = { adjustOrderLine: vi.fn(async () => ({ id: 'order-1' })) };
        checks = { evaluate: vi.fn() };
        lineEdit = {
            assertEditableNow: vi.fn(async () => undefined),
            edit: vi.fn(
                async (
                    ctx: unknown,
                    _id: unknown,
                    _kind: string,
                    change: (c: unknown, o: unknown) => Promise<unknown>,
                ) => {
                    await change(ctx, {
                        lines: [{ id: 'line-1', quantity: 2, productVariant: { sku: 'sku-1' } }],
                    });
                },
            ),
            lineOf: (order: { lines: unknown[] }) => order.lines[0],
        } as never;
        service = new PriceAdjustmentService(
            connection as unknown as TransactionalConnection,
            orderService as unknown as OrderService,
            {
                getActorIdentity: async () => ({ roleCodes: ['r'], branchId: 'b1' }),
                getActorErpId: async () => 'staff-erp-1',
            } as unknown as AccessScopeService,
            checks as unknown as ChecksService,
            {
                visibleIds: vi.fn(
                    async (_ctx: unknown, ids: string[]) =>
                        new Set(ids.filter(id => visibleOrders.includes(id))),
                ),
            } as never,
            {
                forOrderId: vi.fn(async () => [
                    { lineId: 'line-1', reference: 100, effective: 80, percent: 20 },
                ]),
            } as never,
            lineEdit as never,
        );
        visibleOrders = ['order-1'];
    });

    describe('requestAdjustment', () => {
        it('answers an order outside the scope like a missing one, applying and requesting nothing (#263)', async () => {
            checks.evaluate.mockResolvedValue({
                findings: [floorFinding],
                strongestConsequence: 'require-approval',
            });
            visibleOrders = [];
            await expect(
                service.requestAdjustment(
                    mockCtx(['RequestPriceAdjustmentApproval']),
                    'order-1',
                    'line-1',
                    1,
                ),
            ).rejects.toBeInstanceOf(EntityNotFoundError);
            expect(orderLineRepo.findOneOrFail).not.toHaveBeenCalled();
        });

        it('reads the line only within the given order', async () => {
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: 'warn' });
            await service.requestAdjustment(
                mockCtx(['AdjustPriceWithinLimit']),
                'order-1',
                'line-1',
                1,
            );
            expect(orderLineRepo.findOneOrFail).toHaveBeenCalledWith(
                expect.objectContaining({ where: { id: 'line-1', order: { id: 'order-1' } } }),
            );
        });

        it('refuses, applying nothing and requesting nothing, when the policy blocks', async () => {
            checks.evaluate.mockResolvedValue({ strongestConsequence: 'block' });
            await expect(
                service.requestAdjustment(
                    mockCtx(['AdjustPriceWithinLimit']),
                    'order-1',
                    'line-1',
                    1,
                ),
            ).rejects.toBeInstanceOf(ForbiddenError);
            expect(orderService.adjustOrderLine).not.toHaveBeenCalled();
        });

        it('applies directly when the policy is loosened to warn, and checks the variant at the adjust-price stage', async () => {
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: 'warn' });
            const result = await service.requestAdjustment(
                mockCtx(['AdjustPriceWithinLimit']),
                'order-1',
                'line-1',
                1,
            );
            expect(result.decision).toBe('apply-directly');
            expect(checks.evaluate).toHaveBeenCalledWith(
                expect.anything(),
                'manager',
                {
                    roleCodes: ['r'],
                    branchId: 'b1',
                    params: {
                        variantId: 'variant-1',
                        requestedPrice: 1,
                        referencePrice: 100,
                        direction: 'increases-discount',
                    },
                },
                'adjust-price',
            );
        });

        it('applies the price directly and creates no approval request when the policy allows it', async () => {
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: null });
            const ctx = mockCtx(['AdjustPriceWithinLimit']);

            const result = await service.requestAdjustment(
                ctx,
                'order-1',
                'line-1',
                9000,
                'client haggling',
            );

            expect(result).toEqual({ decision: 'apply-directly', approvalRequestId: null });
            expect(orderService.adjustOrderLine).toHaveBeenCalledWith(ctx, 'order-1', 'line-1', 2, {
                manualUnitPrice: 9000,
                manualPriceReason: 'client haggling',
                manualPriceSetterErpId: 'staff-erp-1',
            });
        });

        it('rejects apply-directly when the caller lacks AdjustPriceWithinLimit, applying nothing', async () => {
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: null });
            const ctx = mockCtx([]);

            await expect(service.requestAdjustment(ctx, 'order-1', 'line-1', 9000)).rejects.toThrow(
                ForbiddenError,
            );
            expect(orderService.adjustOrderLine).not.toHaveBeenCalled();
        });

        it('lets a caller with only RequestPriceAdjustmentApproval apply a floor-only price held by the order approval', async () => {
            checks.evaluate.mockResolvedValue({
                findings: [floorFinding],
                strongestConsequence: 'require-approval',
            });
            const ctx = mockCtx(['RequestPriceAdjustmentApproval']);

            const result = await service.requestAdjustment(ctx, 'order-1', 'line-1', 9000);

            expect(result).toEqual({ decision: 'apply-directly', approvalRequestId: null });
            expect(orderService.adjustOrderLine).toHaveBeenCalled();
        });

        it.each(['operator', 'manager'])(
            'lets the default %s role apply a price below the floor held by the order approval, and refuses a role without the rights',
            async code => {
                checks.evaluate.mockResolvedValue({
                    findings: [floorFinding],
                    strongestConsequence: 'require-approval',
                });
                const role = DEFAULT_ROLES.find(r => r.code === code);

                const result = await service.requestAdjustment(
                    mockCtx(role?.permissions ?? []),
                    'order-1',
                    'line-1',
                    9000,
                );

                expect(result).toEqual({ decision: 'apply-directly', approvalRequestId: null });
                await expect(
                    service.requestAdjustment(mockCtx(['UpdateOrder']), 'order-1', 'line-1', 9000),
                ).rejects.toThrow(ForbiddenError);
            },
        );

        it('applies a floor-only finding at once, opens no internal request and applies it through the guarded line edit', async () => {
            checks.evaluate.mockResolvedValue({
                findings: [floorFinding],
                strongestConsequence: 'require-approval',
            });
            const ctx = mockCtx(['AdjustPriceWithinLimit']);

            const result = await service.requestAdjustment(ctx, 'order-1', 'line-1', 50);

            expect(result).toEqual({ decision: 'apply-directly', approvalRequestId: null });
            expect(orderService.adjustOrderLine).toHaveBeenCalled();
            expect(lineEdit.edit).toHaveBeenCalledWith(
                ctx,
                'order-1',
                'discount',
                expect.any(Function),
            );
        });

        it('applies a deep discount directly with the setter ERP id and opens no internal request', async () => {
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: 'warn' });

            const result = await service.requestAdjustment(
                mockCtx(['AdjustPriceWithinLimit']),
                'order-1',
                'line-1',
                10,
            );

            expect(result).toEqual({ decision: 'apply-directly', approvalRequestId: null });
            expect(orderService.adjustOrderLine).toHaveBeenCalledWith(
                expect.anything(),
                'order-1',
                'line-1',
                2,
                {
                    manualUnitPrice: 10,
                    manualPriceReason: null,
                    manualPriceSetterErpId: 'staff-erp-1',
                },
            );
        });
    });
});
