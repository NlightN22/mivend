import { describe, expect, it, vi } from 'vitest';

import { offlineTermsPaymentHandler } from '../../offline-terms-handler';

const place = vi.fn(async (_ctx: unknown, order: { totalWithTax: number }) => ({
    amount: order.totalWithTax,
    decision: {},
    metadata: { public: { creditLimitExceeded: false }, placement: { route: 'erp-now' } },
}));

function fakeInjector(overrides: {
    proformaInvoiceService?: unknown;
    globalSettingsService?: unknown;
}): {
    get: (token: unknown) => unknown;
} {
    const byName: Record<string, unknown> = {
        ProformaInvoiceService: overrides.proformaInvoiceService,
        ProformaInvoiceIssuingService: overrides.proformaInvoiceService,
        GlobalSettingsService: overrides.globalSettingsService,
        CreditPlacementService: { place },
    };
    return {
        get: (token: unknown) => byName[(token as { name: string }).name],
    };
}

const mockOrder = { id: 1, totalWithTax: 1000, currencyCode: 'RUB' } as never;
const mockCtx = {} as never;
const mockMethod = {} as never;

describe('offlineTermsPaymentHandler', () => {
    it('settles as Authorized, surfaces the proforma invoice split in metadata, and does NOT record a PaymentAttempt (no real money has moved yet)', async () => {
        const proformaInvoiceService = {
            issueForOrder: vi.fn().mockResolvedValue({
                current: [
                    { id: 10, organizationId: 1, amount: 600 },
                    { id: 11, organizationId: 2, amount: 400 },
                ],
            }),
            updateStatusForOrder: vi.fn(),
        };
        const globalSettingsService = {
            getSettings: vi
                .fn()
                .mockResolvedValue({ customFields: { organizationSplitEnabled: true } }),
        };
        offlineTermsPaymentHandler.init(
            fakeInjector({ proformaInvoiceService, globalSettingsService }) as never,
        );

        const result = await offlineTermsPaymentHandler.createPayment(
            mockCtx,
            mockOrder,
            1000,
            [],
            {},
            mockMethod,
        );

        expect(result.state).toBe('Authorized');
        expect(
            (result as { metadata: { proformaInvoices?: unknown[] } }).metadata.proformaInvoices,
        ).toEqual([
            { organizationId: 1, amount: 600 },
            { organizationId: 2, amount: 400 },
        ]);
        expect(proformaInvoiceService.updateStatusForOrder).toHaveBeenCalledWith(
            mockCtx,
            1,
            'issued',
        );
    });

    it('declines when the split is required but cannot be computed', async () => {
        const proformaInvoiceService = {
            issueForOrder: vi.fn().mockRejectedValue(new Error('no organizationId')),
        };
        const globalSettingsService = {
            getSettings: vi
                .fn()
                .mockResolvedValue({ customFields: { organizationSplitEnabled: true } }),
        };
        offlineTermsPaymentHandler.init(
            fakeInjector({ proformaInvoiceService, globalSettingsService }) as never,
        );

        const result = await offlineTermsPaymentHandler.createPayment(
            mockCtx,
            mockOrder,
            1000,
            [],
            {},
            mockMethod,
        );

        expect(result.state).toBe('Declined');
    });

    it('does not block payment when the split cannot be computed but enforcement is off', async () => {
        const proformaInvoiceService = {
            issueForOrder: vi.fn().mockRejectedValue(new Error('no organizationId')),
            updateStatusForOrder: vi.fn(),
        };
        const globalSettingsService = {
            getSettings: vi
                .fn()
                .mockResolvedValue({ customFields: { organizationSplitEnabled: false } }),
        };
        offlineTermsPaymentHandler.init(
            fakeInjector({ proformaInvoiceService, globalSettingsService }) as never,
        );

        const result = await offlineTermsPaymentHandler.createPayment(
            mockCtx,
            mockOrder,
            1000,
            [],
            {},
            mockMethod,
        );

        expect(result.state).toBe('Authorized');
    });

    it('applies the credit policy as the bank-transfer form and keeps its placement in the payment metadata', async () => {
        place.mockClear();
        offlineTermsPaymentHandler.init(
            fakeInjector({
                proformaInvoiceService: {
                    issueForOrder: vi.fn().mockResolvedValue({ current: [] }),
                    updateStatusForOrder: vi.fn(),
                },
                globalSettingsService: { getSettings: vi.fn().mockResolvedValue({}) },
            }) as never,
        );
        const result = await offlineTermsPaymentHandler.createPayment(
            mockCtx,
            mockOrder,
            1000,
            [],
            { creditLimitAcknowledged: true },
            mockMethod,
        );
        expect(place).toHaveBeenCalledWith(mockCtx, mockOrder, 'bank-transfer', {
            creditLimitAcknowledged: true,
        });
        expect(
            (result as unknown as { metadata: { placement: unknown } }).metadata.placement,
        ).toEqual({
            route: 'erp-now',
        });
    });

    it('declines an over-limit order of a customer without a manager, with the stable code', async () => {
        place.mockResolvedValueOnce({
            amount: 1000,
            decision: {},
            metadata: {},
            refusedNoManager: true,
        } as never);
        offlineTermsPaymentHandler.init(fakeInjector({ proformaInvoiceService: {} }) as never);

        const result = await offlineTermsPaymentHandler.createPayment(
            mockCtx,
            mockOrder,
            1000,
            [],
            {},
            mockMethod,
        );

        expect(result).toMatchObject({ state: 'Declined' });
        expect((result as { errorMessage: string }).errorMessage).toMatch(/^NO_ASSIGNED_MANAGER/);
    });
});
