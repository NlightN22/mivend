import { describe, it, expect, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import {
    ErpExportDataMissingError,
    InvalidMultiplicityError,
    OrderNotEligibleError,
} from '../../reservation-errors';
import { ApprovalPendingError } from '../../reservation-errors';
import { ReservationFailureService } from '../../reservation-failure.service';
import {
    describeReservationFailure,
    isExpectedReservationError,
    variantIdsOf,
} from '../../reservation-failure';

const skus = new Map([
    ['9', '574726'],
    ['10', '322438'],
]);

describe('describeReservationFailure', () => {
    it('lists the missing ERP-export data: counterparty, contract and per-line fields', () => {
        const error = new ErpExportDataMissingError(
            true,
            [
                {
                    orderLineId: '1',
                    productVariantId: '9',
                    missing: ['organizationId', 'warehouseId'],
                },
            ],
            true,
        );
        expect(describeReservationFailure(error, skus)).toEqual({
            reason: 'ERP_EXPORT_DATA_MISSING',
            detail:
                'customer has no ERP counterparty; no active contract (use Change contract on the order page); ' +
                'SKU 574726: missing organizationId, warehouseId',
        });
    });

    it('maps a pack-size violation and a generic ineligible order to NOT_ELIGIBLE', () => {
        const pack = new InvalidMultiplicityError([
            { orderLineId: '1', productVariantId: '9', quantity: 3, multiplicity: 5 },
        ]);
        expect(describeReservationFailure(pack, skus)).toEqual({
            reason: 'NOT_ELIGIBLE',
            detail: 'SKU 574726: quantity 3, pack 5',
        });
        expect(
            describeReservationFailure(new OrderNotEligibleError('Order not found'), skus),
        ).toEqual({
            reason: 'NOT_ELIGIBLE',
            detail: 'Order not found',
        });
    });

    it('reports anything else as UNEXPECTED and caps the detail length', () => {
        const failure = describeReservationFailure(new Error('x'.repeat(900)), skus);
        expect(failure.reason).toBe('UNEXPECTED');
        expect(failure.detail).toHaveLength(500);
    });
});

describe('isExpectedReservationError / variantIdsOf', () => {
    it('treats the domain errors as expected and nothing else', () => {
        expect(isExpectedReservationError(new ErpExportDataMissingError(false, []))).toBe(true);
        expect(isExpectedReservationError(new InvalidMultiplicityError([]))).toBe(true);
        expect(isExpectedReservationError(new OrderNotEligibleError('x'))).toBe(true);
        expect(isExpectedReservationError(new Error('db down'))).toBe(false);
    });

    it('collects the variant ids to look up SKUs for, none for other errors', () => {
        const error = new ErpExportDataMissingError(false, [
            { orderLineId: '1', productVariantId: '9', missing: ['warehouseId'] },
        ]);
        expect(variantIdsOf(error)).toEqual(['9']);
        expect(variantIdsOf(new Error('x'))).toEqual([]);
    });
});

describe('ReservationFailureService.toStaffError', () => {
    const ctx = {} as unknown as RequestContext;
    const service = new ReservationFailureService(
        {
            getRepository: () => ({ find: vi.fn(async () => [{ id: 9, sku: '574726' }]) }),
        } as unknown as TransactionalConnection,
        { send: vi.fn() } as never,
        { managerOf: vi.fn() } as never,
    );

    it('gives the manager the same reason and SKU lines as the order page', async () => {
        const error = new ErpExportDataMissingError(false, [
            { orderLineId: '1', productVariantId: '9', missing: ['warehouseId'] },
        ]);

        const staffError = await service.toStaffError(ctx, error);

        expect(staffError.message).toBe(
            'Missing data for the ERP: SKU 574726: missing warehouseId',
        );
    });

    it.each(['APPROVAL_PENDING', 'APPROVAL_NOT_PASSED'] as const)(
        'keeps the stable code %s in the error extensions for the portal',
        async code => {
            const staffError = await service.toStaffError(ctx, new ApprovalPendingError(code));
            expect(
                (staffError as unknown as { extensions: { code: string } }).extensions.code,
            ).toBe(code);
        },
    );

    it('hands any other error back untouched', async () => {
        const error = new Error('db down');
        expect(await service.toStaffError(ctx, error)).toBe(error);
    });
});

interface SendInput {
    recipientType: string;
    recipientId?: string | null;
    orderId: string;
    sourceType: string;
    sourceId: string;
    message: string;
}

describe('ReservationFailureService.record notification', () => {
    const ctx = {} as unknown as RequestContext;
    const setup = (managerId: string | null, sendError?: Error) => {
        const update = vi.fn(async () => undefined);
        const send = vi.fn(async (_ctx: unknown, _input: SendInput) => {
            if (sendError) throw sendError;
            return null;
        });
        const txCtx = { inTransaction: true };
        const withTransaction = vi.fn(async (_ctx: unknown, work: (c: unknown) => unknown) =>
            work(txCtx),
        );
        const connection = {
            withTransaction,
            getRepository: () => ({
                update,
                find: vi.fn(async () => [{ id: 9, sku: '574726' }]),
                findOne: vi.fn(async () => ({ id: 5, code: '1000-5' })),
            }),
        } as unknown as TransactionalConnection;
        const service = new ReservationFailureService(
            connection,
            { send } as never,
            {
                managerOf: vi.fn(async () => managerId),
            } as never,
        );
        return { service, send, update, txCtx };
    };
    const refusal = new InvalidMultiplicityError([
        { orderLineId: '1', productVariantId: '9', quantity: 25, multiplicity: 10 },
    ]);

    it("tells the order's manager about a refused reserve, naming the line and the pack", async () => {
        const { service, send } = setup('42');
        await service.record(ctx, '5', refusal);
        expect(send).toHaveBeenCalledTimes(1);
        const input = send.mock.calls[0][1];
        expect(input).toMatchObject({
            recipientType: 'administrator',
            recipientId: '42',
            orderId: '5',
            sourceType: 'reservation-refused',
        });
        expect(input.message).toContain('SKU 574726: quantity 25, pack 10');
        expect(input.message.split('\n')[0]).toMatch(/^\S+ [A-Z_]+$/);
    });

    // The payment path records outside a transaction, where a bare SAVEPOINT is refused (#204).
    it('sends inside a transaction of its own, whatever the caller holds', async () => {
        const { service, send, txCtx } = setup('42');
        await service.record(ctx, '5', refusal);
        expect(send.mock.calls[0][0]).toBe(txCtx);
    });

    it('goes to every staff member who sees the order when it has no manager', async () => {
        const { service, send } = setup(null);
        await service.record(ctx, '5', refusal);
        expect(send.mock.calls[0][1].recipientType).toBe('administrator-broadcast');
    });

    it('does not notify for an unexpected error and still records it', async () => {
        const { service, send, update } = setup('42');
        await service.record(ctx, '5', new Error('db down'));
        expect(update).toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
    });

    it('keeps the recorded reason when the notification cannot be sent', async () => {
        const { service, update } = setup('42', new Error('down'));
        await expect(service.record(ctx, '5', refusal)).resolves.toBeUndefined();
        expect(update).toHaveBeenCalled();
    });

    it('keys the notification by the order, so a repeat or a changed reason updates one open row', async () => {
        const { service, send } = setup('42');
        await service.record(ctx, '5', refusal);
        await service.record(ctx, '5', new OrderNotEligibleError('not today'));
        expect(send.mock.calls[0][1].sourceId).toBe('1000-5');
        expect(send.mock.calls[1][1].sourceId).toBe('1000-5');
    });
});
