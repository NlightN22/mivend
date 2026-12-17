// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import { placedByLabel } from '../../components/orders/ordersListRows';
import type { ManagerOption, OrderListItem } from '../../api/orders';

const terms = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/contracts', () => ({ fetchCounterpartyContractTerms: terms.fetch }));
vi.mock('../../api/reservation', () => ({
    fetchOrderContracts: vi.fn().mockResolvedValue([]),
    setOrderContract: vi.fn(),
}));

import OrderHeaderFields from '../../components/order-detail/OrderHeaderFields.vue';

const managers = [{ id: '7', name: 'Pat Manager' }] as ManagerOption[];
const listOrder = (customFields: Record<string, unknown>): OrderListItem =>
    ({
        customer: { firstName: 'Ann', lastName: 'Buyer' },
        customFields,
    }) as unknown as OrderListItem;

describe('orders list: placed by', () => {
    beforeEach(() => setLocale('en'));

    it('shows the ERP as the source of an external order', () => {
        expect(placedByLabel(listOrder({ isExternal: true }), managers)).toBe('ERP');
    });

    it('keeps the customer name and the administrator for other orders', () => {
        expect(placedByLabel(listOrder({ isExternal: false }), managers)).toBe('Ann Buyer');
        expect(
            placedByLabel(listOrder({ isExternal: false, placedByAdministratorId: '7' }), managers),
        ).toBe('Pat Manager');
    });
});

describe('order header contract', () => {
    beforeEach(() => {
        setLocale('en');
        setActivePinia(createPinia());
        terms.fetch.mockReset().mockResolvedValue([{ erpId: 'erp-contract-1', name: 'Supply 1' }]);
    });

    const mountHeader = (customFields: Record<string, unknown>) =>
        mount(OrderHeaderFields, {
            props: {
                order: { id: '1', shippingLines: [], counterparty: { id: 'cp-1' }, customFields },
                reservedUntil: null,
                contractLocked: false,
                blockedSkus: [],
                blockedTone: 'warning',
                missingTone: 'warning',
                canEditDelivery: false,
            } as never,
            global: {
                plugins: [i18n],
                stubs: {
                    OrderDeliveryPanel: true,
                    OrderErpRegistration: true,
                    ErpDocumentsLink: true,
                },
            },
        });

    it('shows the ERP contract read-only and no warning for an external order', async () => {
        terms.fetch.mockResolvedValue([]);
        const w = mountHeader({ isExternal: true, erpContractId: 'erp-contract-1' });
        await flushPromises();
        expect(w.get('[data-testid="order-erp-contract"]').text()).toBe(
            'Contract from the ERP: erp-contract-1',
        );
        expect(w.text()).not.toContain('No active contract');
        expect(w.find('.order-contract').exists()).toBe(false);
    });

    it('shows the contract name when the counterparty has a matching contract', async () => {
        const w = mountHeader({ isExternal: true, erpContractId: 'erp-contract-1' });
        await flushPromises();
        expect(terms.fetch).toHaveBeenCalledWith('cp-1');
        expect(w.get('[data-testid="order-erp-contract"]').text()).toBe(
            'Contract from the ERP: Supply 1',
        );
    });

    it('falls back to the id when no contract matches or the load fails', async () => {
        const noMatch = mountHeader({ isExternal: true, erpContractId: 'other' });
        await flushPromises();
        expect(noMatch.get('[data-testid="order-erp-contract"]').text()).toContain('other');
        terms.fetch.mockRejectedValue(new Error('down'));
        const failed = mountHeader({ isExternal: true, erpContractId: 'erp-contract-1' });
        await flushPromises();
        expect(failed.get('[data-testid="order-erp-contract"]').text()).toContain('erp-contract-1');
    });

    it('keeps the contract panel and its warning for a portal order', async () => {
        const w = mountHeader({ isExternal: false });
        await flushPromises();
        expect(w.find('[data-testid="order-erp-contract"]').exists()).toBe(false);
        expect(w.text()).toContain('No active contract');
    });
});
