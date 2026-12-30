// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const state = vi.hoisted(() => ({ sites: [] as unknown[] }));
vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }));
vi.mock('../../api/deliverySites', () => ({
    fetchDeliverySites: () => Promise.resolve(state.sites),
}));
vi.mock('../../api/orderDelivery', () => ({ setOrderDelivery: vi.fn() }));

import OrderDeliveryPanel from '../../components/order-detail/OrderDeliveryPanel.vue';

const site = (id: string, own: boolean): unknown => ({
    own,
    counterpartyId: own ? '1' : '2',
    counterpartyName: own ? 'Own LLC' : 'Sibling LLC',
    point: {
        id,
        name: `Site ${id}`,
        address: `Street ${id}`,
        isActive: true,
        customerStatus: 'active',
    },
});

async function open(tradingPointId: string): Promise<void> {
    document.body.innerHTML = '';
    await setLocale('en');
    mount(OrderDeliveryPanel, {
        props: {
            orderId: 'o1',
            shippingCodes: ['courier'],
            tradingPointId,
            deliveryAddress: null,
            counterpartyId: '1',
            canEdit: true,
        },
        global: { plugins: [i18n] },
        attachTo: document.body,
    });
    await flushPromises();
}

describe('OrderDeliveryPanel: sites of the partner', () => {
    beforeEach(() => {
        state.sites = [site('10', true), site('20', false)];
    });

    it('shows no warning for the own site', async () => {
        await open('10');
        expect(document.body.querySelector('[data-testid=delivery-foreign-site]')).toBeNull();
    });

    it('warns when the chosen site belongs to another counterparty of the partner', async () => {
        await open('20');
        const note = document.body.querySelector('[data-testid=delivery-foreign-site]');
        expect(note?.textContent).toContain('Sibling LLC');
        expect(note?.textContent).toContain('still accepted');
    });
});
