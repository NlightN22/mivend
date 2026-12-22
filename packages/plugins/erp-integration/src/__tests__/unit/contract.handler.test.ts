import { describe, it, expect, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ContractStreamHandler } from '../../handlers/contract.handler';
import { MissingDependencyError, MissingReferenceError } from '../../types';

function makeHandler(
    upsertActiveState = vi.fn().mockResolvedValue(undefined),
    findByErpId = vi.fn().mockResolvedValue({ id: 'local-cp-1' }),
    deactivateTombstone = vi.fn().mockResolvedValue(undefined),
): {
    handler: ContractStreamHandler;
    contractService: {
        upsertActiveState: ReturnType<typeof vi.fn>;
        deactivateTombstone: ReturnType<typeof vi.fn>;
    };
    counterpartyService: { findByErpId: ReturnType<typeof vi.fn> };
} {
    const contractService = {
        upsertActiveState,
        deactivateTombstone,
        findByErpId: vi.fn().mockResolvedValue({ id: 'local-contract' }),
    };
    const counterpartyService = { findByErpId };
    const handler = new ContractStreamHandler(
        contractService as never,
        counterpartyService as never,
        { attachContract: vi.fn() } as never,
        { requestForContract: vi.fn(), drainSoon: vi.fn() } as never,
        { replaceForContract: vi.fn(), markContractDeleted: vi.fn() } as never,
        { codeOf: vi.fn().mockResolvedValue('USD') } as never,
    );
    return { handler, contractService, counterpartyService };
}

describe('ContractStreamHandler', () => {
    const ctx = {} as RequestContext;

    it('resolves counterpartyId to the local Counterparty.id before upserting', async () => {
        const { handler, contractService, counterpartyService } = makeHandler();

        await handler.apply(ctx, 'contract-1', {
            name: 'General contract',
            isActive: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'СПокупателем',
            contractType: 'ТоварыИУслуги',
        });

        expect(counterpartyService.findByErpId).toHaveBeenCalledWith(ctx, 'erp-cp-1');
        expect(contractService.upsertActiveState).toHaveBeenCalledWith(
            ctx,
            'contract-1',
            expect.objectContaining({ counterpartyId: 'local-cp-1', name: 'General contract' }),
        );
    });

    it('hands a canonical echoed mivend uuid to the contract service, null for none or anything else', async () => {
        const { handler, contractService } = makeHandler();
        const base = {
            name: 'General contract',
            isActive: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'СПокупателем',
            contractType: 'ТоварыИУслуги',
        };

        await handler.apply(ctx, 'contract-1', { ...base, externalUuid: 'uuid-from-mivend' });
        await handler.apply(ctx, 'contract-2', base);
        await handler.apply(ctx, 'contract-3', {
            ...base,
            externalUuid: '{F8169883-5D1E-4B23-8380-04BE21FF4346}',
        });
        await handler.apply(ctx, 'contract-4', {
            ...base,
            externalUuid: 'F8169883-5D1E-4B23-8380-04BE21FF4346',
        });

        const [first, second, braced, upper] = contractService.upsertActiveState.mock.calls.map(
            call => call[2],
        );
        expect(first.externalUuid).toBeNull();
        expect(second.externalUuid).toBeNull();
        expect(braced.externalUuid).toBeNull();
        expect(upper.externalUuid).toBe('f8169883-5d1e-4b23-8380-04be21ff4346');
    });

    it('passes the contract date and end date as calendar days, null when the ERP has none', async () => {
        const { handler, contractService } = makeHandler();
        const named = { name: 'General contract', isActive: true, counterpartyId: 'erp-cp-1' };

        await handler.apply(ctx, 'contract-1', {
            ...named,
            number: '17/A',
            contractDate: '2026-01-15T12:00:00Z',
            validUntil: '2026-12-31T12:00:00Z',
        });
        await handler.apply(ctx, 'contract-1', named);

        const [first, second] = contractService.upsertActiveState.mock.calls.map(call => call[2]);
        expect(first).toMatchObject({ contractDate: '2026-01-15', validTo: '2026-12-31' });
        expect(first).not.toHaveProperty('number');
        expect(second).toMatchObject({ contractDate: null, validTo: null });
    });

    it('drops a date with a mistyped year instead of failing the contract', async () => {
        const { handler, contractService } = makeHandler();
        await handler.apply(ctx, 'contract-1', {
            name: 'General contract',
            isActive: true,
            contractDate: '0019-12-31T12:00:00Z',
            validUntil: '0027-05-25T12:00:00Z',
        });

        expect(contractService.upsertActiveState.mock.calls[0]![2]).toMatchObject({
            contractDate: null,
            validTo: null,
        });
    });

    it('stores the currency code resolved from currencyId and keeps the stored one when the event omits it', async () => {
        const { handler, contractService } = makeHandler();
        const named = {
            name: 'General contract',
            isActive: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
        };

        await handler.apply(ctx, 'contract-1', { ...named, currencyId: 'cur-1' });
        await handler.apply(ctx, 'contract-1', named);

        expect(contractService.upsertActiveState.mock.calls[0][2].currency).toBe('USD');
        expect(contractService.upsertActiveState.mock.calls[1][2].currency).toBeUndefined();
    });

    it('parks the contract while its currency is not synced yet, writing nothing', async () => {
        const { handler, contractService } = makeHandler();
        (handler as unknown as { currencies: { codeOf: unknown } }).currencies.codeOf = vi
            .fn()
            .mockRejectedValue(new MissingReferenceError('currency not synced'));
        await expect(
            handler.apply(ctx, 'contract-1', {
                name: 'C',
                counterpartyId: 'erp-cp-1',
                currencyId: 'cur-1',
            }),
        ).rejects.toBeInstanceOf(MissingReferenceError);
        expect(contractService.upsertActiveState).not.toHaveBeenCalled();
    });

    // Ordinary eventual-consistency race (Kafka gives no cross-topic ordering guarantee) —
    // retryable, same as every sibling handler's cross-entity dependency.
    it('throws MissingDependencyError when the counterparty erpId is not synced yet', async () => {
        const { handler, contractService } = makeHandler(
            undefined,
            vi.fn().mockResolvedValue(null),
        );

        await expect(
            handler.apply(ctx, 'contract-1', {
                name: 'General contract',
                isActive: true,
                counterpartyId: 'erp-cp-unknown',
                organizationId: 'org-1',
                priceTypeId: 'pt-1',
                contractKind: 'СПокупателем',
                contractType: 'ТоварыИУслуги',
            }),
        ).rejects.toThrow(MissingDependencyError);
        expect(contractService.upsertActiveState).not.toHaveBeenCalled();
    });

    // A tombstone has no name: deactivate by erpId only, never look up the counterparty
    // and never call upsertActiveState, since a tombstone has no data to upsert with.
    it('deactivates by erpId only on a tombstone, without any counterparty lookup or field write', async () => {
        const { handler, contractService, counterpartyService } = makeHandler();

        await handler.apply(ctx, 'contract-1', {
            isDeleted: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'СПокупателем',
            contractType: 'ТоварыИУслуги',
        });

        expect(contractService.deactivateTombstone).toHaveBeenCalledWith(ctx, 'contract-1');
        expect(counterpartyService.findByErpId).not.toHaveBeenCalled();
        expect(contractService.upsertActiveState).not.toHaveBeenCalled();
    });

    it('stores isCustomerContract only when the ERP says true; an absent flag is not a customer contract', async () => {
        const { handler, contractService } = makeHandler();
        const base = {
            name: 'Deal',
            isActive: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'СПокупателем',
            contractType: 'ТоварыИУслуги',
        };

        await handler.apply(ctx, 'contract-1', { ...base, isCustomerContract: true });
        await handler.apply(ctx, 'contract-2', base);

        expect(contractService.upsertActiveState.mock.calls[0][2]).toMatchObject({
            isCustomerContract: true,
        });
        expect(contractService.upsertActiveState.mock.calls[1][2]).toMatchObject({
            isCustomerContract: false,
        });
    });

    it('reads controlledIndividually as false, not undefined, when absent (proto3 zero-value omission)', async () => {
        const { handler, contractService } = makeHandler();

        await handler.apply(ctx, 'contract-1', {
            name: 'General contract',
            isActive: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'СПокупателем',
            contractType: 'ТоварыИУслуги',
            controlledIndividually: true,
            creditLimit: '10000',
        });

        expect(contractService.upsertActiveState).toHaveBeenCalledWith(
            ctx,
            'contract-1',
            expect.objectContaining({ controlledIndividually: true, creditLimit: '10000' }),
        );

        contractService.upsertActiveState.mockClear();
        await handler.apply(ctx, 'contract-2', {
            name: 'Other contract',
            isActive: true,
            counterpartyId: 'erp-cp-1',
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'СПокупателем',
            contractType: 'ТоварыИУслуги',
        });
        const call = contractService.upsertActiveState.mock.calls[0][2];
        // Absent must read as false (a real true→false transition from ERP never re-sends the
        // key), never left undefined/"unchanged" — that would freeze a stale `true` forever.
        expect(call.controlledIndividually).toBe(false);
        expect(call.debtDaysLimit).toBeNull();
        expect(call.paymentDelayDays).toBeNull();
        expect(call.creditLimit).toBeUndefined();
    });
});
