// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { buildCustomersColumns } from '../../components/customers/customersColumns';
import { toCustomerPartner } from '../../components/customers/customersRows';
import CustomerPartnerCell from '../../components/customers/CustomerPartnerCell.vue';
import en from '../../i18n/en/customers';
import ru from '../../i18n/ru/customers';

describe('customer partner column', () => {
    it('maps the server value to none, exists (masked) or a link', () => {
        expect(toCustomerPartner(null)).toEqual({ state: 'none' });
        expect(toCustomerPartner(undefined)).toEqual({ state: 'none' });
        expect(toCustomerPartner({ id: null, name: null })).toEqual({ state: 'exists' });
        expect(toCustomerPartner({ id: '7', name: 'Partner A' })).toEqual({
            state: 'linked',
            id: '7',
            name: 'Partner A',
        });
    });

    it('filters by the server hasPartner field with a yes/no condition', () => {
        const column = buildCustomersColumns().find(c => c.field === 'partner');
        expect(column?.filterField).toBe('hasPartner');
        expect(column?.filterType).toBe('boolean');
        expect(column?.sortField).toBeUndefined();
    });

    it('has the same partner keys in both languages', () => {
        expect(Object.keys(en.list.partner)).toEqual(Object.keys(ru.list.partner));
        expect(en.list.columns.partner).toBeTruthy();
        expect(ru.list.columns.partner).toBeTruthy();
        expect(en.list.views['no-partner']).toBeTruthy();
        expect(ru.list.views['no-partner']).toBeTruthy();
    });

    const render = (partner: Parameters<typeof toCustomerPartner>[0]): ReturnType<typeof mount> =>
        mount(CustomerPartnerCell, {
            props: { partner: toCustomerPartner(partner) },
            global: {
                plugins: [
                    createI18n({
                        legacy: false,
                        locale: 'en',
                        messages: { en: { customers: en } },
                    }),
                ],
                stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
            },
        });

    it('links to the partner card, and shows plain text without a link when none or masked', () => {
        const linked = render({ id: '7', name: 'Partner A' });
        expect(linked.find('a').attributes('href')).toBe('/partners/7');
        expect(linked.text()).toBe('Partner A');
        expect(render(null).find('a').exists()).toBe(false);
        expect(render(null).text()).toBe('No partner');
        const masked = render({ id: null, name: null });
        expect(masked.find('a').exists()).toBe(false);
        expect(masked.text()).toBe('Partner exists');
    });
});
