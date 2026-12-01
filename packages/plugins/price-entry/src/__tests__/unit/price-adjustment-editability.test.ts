import { describe, it, expect, vi } from 'vitest';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { PriceAdjustmentService } from '../../price-adjustment.service';

const REASON = 'The order was already sent to the ERP; cancel it instead';
const ctx = { userHasPermissions: () => true } as unknown as RequestContext;

function build(): {
    service: PriceAdjustmentService;
    lineEdit: { assertEditableNow: ReturnType<typeof vi.fn>; edit: ReturnType<typeof vi.fn> };
    approvals: { createRequest: ReturnType<typeof vi.fn>; decide: ReturnType<typeof vi.fn> };
    checks: { evaluate: ReturnType<typeof vi.fn> };
} {
    const lineEdit = { assertEditableNow: vi.fn(async () => undefined), edit: vi.fn() };
    const approvals = {
        createRequest: vi.fn(async () => ({ id: 'req-1' })),
        decide: vi.fn(async () => ({ id: 'req-1', status: 'rejected' })),
    };
    const checks = { evaluate: vi.fn() };
    const repo = {
        findOneOrFail: vi.fn(async () => ({ quantity: 1, productVariant: { id: 'v1' } })),
        findOne: vi.fn(async () => ({
            requestType: 'priceAdjustmentApproval',
            payload: JSON.stringify({ orderId: 'order-1' }),
        })),
    };
    const service = new PriceAdjustmentService(
        { getRepository: () => repo } as never,
        { adjustOrderLine: vi.fn() } as never,
        { getActorIdentity: async () => ({}) } as never,
        checks as never,
        approvals as never,
        { visibleIds: async () => new Set(['order-1']) } as never,
        { forOrderId: async () => [] } as never,
        lineEdit as never,
    );
    return { service, lineEdit, approvals, checks };
}

describe('PriceAdjustmentService order editability', () => {
    it.each([
        ['applies directly', 'none'],
        ['asks for approval', 'require-approval'],
    ])(
        'refuses a request that %s on an order that cannot be edited, with the guard reason',
        async (_l, consequence) => {
            const { service, lineEdit, approvals, checks } = build();
            lineEdit.assertEditableNow.mockRejectedValue(new UserInputError(REASON));
            checks.evaluate.mockResolvedValue({ findings: [], strongestConsequence: consequence });

            await expect(service.requestAdjustment(ctx, 'order-1', 'line-1', 50)).rejects.toThrow(
                REASON,
            );
            expect(approvals.createRequest).not.toHaveBeenCalled();
            expect(lineEdit.edit).not.toHaveBeenCalled();
        },
    );

    it('rejects an approval whose order stopped being editable, with the reason as the comment', async () => {
        const { service, lineEdit, approvals } = build();
        lineEdit.assertEditableNow.mockRejectedValue(new UserInputError(REASON));

        await service.decideAndApply(ctx, 'req-1', 'approved', 'ok');

        expect(approvals.decide).toHaveBeenCalledTimes(1);
        expect(approvals.decide).toHaveBeenCalledWith(
            ctx,
            'req-1',
            'rejected',
            `ok - Not applied: ${REASON}`,
        );
        expect(lineEdit.edit).not.toHaveBeenCalled();
    });

    it('does not read the order for a rejection by the approver', async () => {
        const { service, lineEdit, approvals } = build();

        await service.decideAndApply(ctx, 'req-1', 'rejected', 'no');

        expect(lineEdit.assertEditableNow).not.toHaveBeenCalled();
        expect(approvals.decide).toHaveBeenCalledWith(ctx, 'req-1', 'rejected', 'no');
    });

    it('lets an unexpected error from the check through instead of swallowing it', async () => {
        const { service, lineEdit, approvals } = build();
        lineEdit.assertEditableNow.mockRejectedValue(new Error('db down'));

        await expect(service.decideAndApply(ctx, 'req-1', 'approved')).rejects.toThrow('db down');
        expect(approvals.decide).not.toHaveBeenCalled();
    });
});
