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
    const service = new ReservationFailureService({
        getRepository: () => ({ find: vi.fn(async () => [{ id: 9, sku: '574726' }]) }),
    } as unknown as TransactionalConnection);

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
