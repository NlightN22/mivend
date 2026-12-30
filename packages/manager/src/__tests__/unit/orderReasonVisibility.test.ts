// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const state = vi.hoisted(() => ({ rights: new Set<string>(), view: null as unknown }));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (code: string) => state.rights.has(code) }),
}));
vi.mock('../../api/orderPrepaymentApproval', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/orderPrepaymentApproval')>()),
    fetchPrepaymentApproval: () => Promise.resolve(state.view),
}));

import OrderPrepaymentRequest from '../../components/order-detail/OrderPrepaymentRequest.vue';
import OrderDeliveryPanel from '../../components/order-detail/OrderDeliveryPanel.vue';
import PaymentReceivedPanel from '../../components/order-detail/PaymentReceivedPanel.vue';

const global = { plugins: [i18n] };
const text = (): string => document.body.textContent ?? '';

describe('a reason is shown to every viewer, only the action depends on the right', () => {
    beforeEach(async () => {
        document.body.innerHTML = '';
        state.rights = new Set();
        window.matchMedia = ((query: string) => ({
            matches: false,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        })) as unknown as typeof window.matchMedia;
        await setLocale('en');
    });

    it('shows the credit limit panel without the right, with an inactive button and a note', async () => {
        state.view = { canRequest: true, state: null };
        mount(OrderPrepaymentRequest, {
            props: { orderId: 'o1', approvalState: null },
            global,
            attachTo: document.body,
        });
        await flushPromises();
        const button = document.body.querySelector('button');
        expect(button?.hasAttribute('disabled')).toBe(true);
        expect(document.body.querySelector('[data-testid=prepayment-rights-note]')).not.toBeNull();
    });

    it('activates the request button with the right and drops the note', async () => {
        state.rights = new Set(['ConfirmOrder']);
        state.view = { canRequest: true, state: null };
        mount(OrderPrepaymentRequest, {
            props: { orderId: 'o1', approvalState: null },
            global,
            attachTo: document.body,
        });
        await flushPromises();
        expect(document.body.querySelector('button')?.hasAttribute('disabled')).toBe(false);
        expect(document.body.querySelector('[data-testid=prepayment-rights-note]')).toBeNull();
    });

    it('shows the state of an existing request to a viewer without the right', async () => {
        state.view = { canRequest: false, state: 'waiting' };
        mount(OrderPrepaymentRequest, {
            props: { orderId: 'o1', approvalState: null },
            global,
            attachTo: document.body,
        });
        await flushPromises();
        expect(text()).toContain('Waiting');
    });

    it('shows the pending payment badge to a viewer without the right and keeps its action off', async () => {
        const wrapper = mount(PaymentReceivedPanel, {
            props: { orderId: 'o1', payments: [{ method: 'cash', state: 'Authorized' }] },
            global,
            attachTo: document.body,
        });
        expect(text()).toContain('Payment awaiting');
        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(document.body.querySelector('[data-testid=payment-rights-note]')).not.toBeNull();
    });

    it('keeps the delivery controls visible and inactive without the right, with a note', async () => {
        mount(OrderDeliveryPanel, {
            props: {
                orderId: 'o1',
                shippingCodes: [],
                tradingPointId: null,
                deliveryAddress: null,
                counterpartyId: null,
                canEdit: true,
            },
            global,
            attachTo: document.body,
        });
        expect(document.body.querySelector('[data-testid=delivery-rights-note]')).not.toBeNull();
        expect(
            [...document.body.querySelectorAll('button')].every(b => b.hasAttribute('disabled')),
        ).toBe(true);
    });
});
