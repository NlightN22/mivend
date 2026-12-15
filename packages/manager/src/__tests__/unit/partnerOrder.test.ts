// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import en from '../../i18n/en/partnerOrder';
import ru from '../../i18n/ru/partnerOrder';
import readiness from '../../i18n/en/orderReadiness';

const api = vi.hoisted(() => ({
    counterparties: vi.fn(),
    admin: vi.fn(),
    permissions: new Set<string>(),
}));
vi.mock('../../api/partners', () => ({ fetchPartnerCounterparties: api.counterparties }));
vi.mock('../../api/client', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/client')>()),
    adminApi: api.admin,
}));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (p: string) => api.permissions.has(p) }),
}));

import PartnerOrderAction from '../../components/partners/PartnerOrderAction.vue';

const row = (id: string): Record<string, unknown> => ({
    counterpartyId: id,
    name: `Counterparty ${id}`,
    inn: null,
});
const point = (id: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
    id,
    name: `Point ${id}`,
    address: 'Address',
    isActive: true,
    customerStatus: 'active',
    ...over,
});

let wrapper: VueWrapper;

async function openDialog(): Promise<void> {
    wrapper = mount(PartnerOrderAction, {
        props: { partner: { id: '7', name: 'Partner 7' } },
        global: { plugins: [i18n], stubs: { teleport: true } },
    });
    await wrapper.get('[data-testid=partner-order]').trigger('click');
    await flushPromises();
}

describe('order from a partner', () => {
    beforeEach(() => {
        setLocale('en');
        api.permissions = new Set(['CreateOrder', 'ReadPartners']);
        api.counterparties.mockReset();
        api.admin.mockReset().mockResolvedValue({
            counterparty: {
                tradingPoints: [
                    point('1'),
                    point('2', { isActive: false }),
                    point('3', { customerStatus: 'removed' }),
                ],
            },
        });
    });
    afterEach(() => {
        wrapper.unmount();
        vi.unstubAllGlobals();
    });

    it.each(['CreateOrder', 'ReadPartners'])('is hidden without %s', permission => {
        api.permissions.delete(permission);
        wrapper = mount(PartnerOrderAction, { global: { plugins: [i18n] } });
        expect(wrapper.find('[data-testid=partner-order]').exists()).toBe(false);
    });

    it('skips the counterparty step for a single one and offers only usable points', async () => {
        api.counterparties.mockResolvedValue({ items: [row('11')], totalItems: 1 });
        await openDialog();
        expect(wrapper.text()).toContain('Counterparty 11');
        expect(wrapper.text()).not.toContain(en.change);
        expect(wrapper.findAll('option').map(o => o.attributes('value'))).toEqual(['', '1']);
    });

    it('asks which of several counterparties, then starts for it and the chosen point', async () => {
        api.counterparties.mockResolvedValue({ items: [row('11'), row('12')], totalItems: 2 });
        await openDialog();
        expect(api.admin).not.toHaveBeenCalled();
        const submit = wrapper.get('button[type=submit]');
        expect(submit.attributes('disabled')).toBeDefined();

        await wrapper.findAll('li')[1].get('button').trigger('click');
        await flushPromises();
        await wrapper.get('select').setValue('1');
        const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
        vi.stubGlobal('open', () => tab);
        api.admin.mockResolvedValue({
            startActingSession: { ticket: 't', storefrontUrl: 'https://shop.test', expiresAt: 'x' },
        });
        await wrapper.get('form').trigger('submit');
        await flushPromises();

        expect(api.admin.mock.lastCall?.[1]).toEqual({ counterpartyId: '12', tradingPointId: '1' });
        expect(tab.location.href).toBe('https://shop.test/acting#ticket=t');
        expect(wrapper.find('form').exists()).toBe(false);
    });

    it('keeps the dialog open with the server refusal', async () => {
        api.counterparties.mockResolvedValue({ items: [row('11')], totalItems: 1 });
        await openDialog();
        vi.stubGlobal('open', () => null);
        api.admin.mockRejectedValue(new Error('The counterparty is inactive in the ERP'));
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('The counterparty is inactive in the ERP');
    });

    it('lists why the order is blocked and disables the start until it is fixed', async () => {
        api.counterparties.mockResolvedValue({ items: [row('11')], totalItems: 1 });
        api.admin.mockImplementation(async (doc: unknown) =>
            JSON.stringify(doc).includes('orderReadiness')
                ? {
                      orderReadiness: {
                          ready: false,
                          items: [{ code: 'no-usable-contract', severity: 'error', subject: null }],
                      },
                  }
                : { counterparty: { tradingPoints: [point('1')] } },
        );
        await openDialog();
        expect(wrapper.text()).toContain(readiness.codes['no-usable-contract']);
        expect(wrapper.text()).not.toContain('no-usable-contract');
        expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();
    });

    it('has the same keys in en and ru', () => {
        expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
    });
});
