import { describe, it, expect, vi } from 'vitest';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { PriceAdjustmentService } from '../../price-adjustment.service';

const REASON = 'The order was already sent to the ERP; cancel it instead';
const ctx = { userHasPermissions: () => true } as unknown as RequestContext;

function build(): {
    service: PriceAdjustmentService;
    lineEdit: { assertEditableNow: ReturnType<typeof vi.fn>; edit: ReturnType<typeof vi.fn> };
    checks: { evaluate: ReturnType<typeof vi.fn> };
} {
    const lineEdit = { assertEditableNow: vi.fn(async () => undefined), edit: vi.fn() };
    const checks = { evaluate: vi.fn() };
    const repo = {
        findOneOrFail: vi.fn(async () => ({ quantity: 1, productVariant: { id: 'v1' } })),
    };
    const service = new PriceAdjustmentService(
        { getRepository: () => repo } as never,
        { adjustOrderLine: vi.fn() } as never,
        { getActorIdentity: async () => ({}) } as never,
        checks as never,
        { visibleIds: async () => new Set(['order-1']) } as never,
        { forOrderId: async () => [] } as never,
        lineEdit as never,
        { getForCustomer: async () => null } as never,
    );
    return { service, lineEdit, checks };
}

describe('PriceAdjustmentService order editability', () => {
    it.each([
        ['applies directly', 'none'],
        ['asks for approval', 'require-approval'],
    ])(
        'refuses a request that %s on an order that cannot be edited, with the guard reason',
        async (_l, consequence) => {
            const { service, lineEdit, checks } = build();
            lineEdit.assertEditableNow.mockRejectedValue(new UserInputError(REASON));
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: consequence });

            await expect(service.requestAdjustment(ctx, 'order-1', 'line-1', 50)).rejects.toThrow(
                REASON,
            );
            expect(lineEdit.edit).not.toHaveBeenCalled();
        },
    );
});
