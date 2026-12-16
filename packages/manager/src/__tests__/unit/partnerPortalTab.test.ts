// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import {
    portalSummary,
    portalUserRows,
    type PartnerPortalCounterparty,
} from '../../api/partnerPortalUsers';
import PartnerPortalSummary from '../../components/partners/PartnerPortalSummary.vue';
import PartnerPortalUsers from '../../components/partners/PartnerPortalUsers.vue';

const user = (id: string, active = true): PartnerPortalCounterparty['users'][number] => ({
    id,
    firstName: 'Ann',
    lastName: id,
    emailAddress: `u${id}@example.com`,
    portalRole: 'buyer',
    active,
    phoneNumber: id === 'a' ? '+10000000000' : null,
    lastLoginAt: id === 'a' ? '2026-12-01T10:00:00.000Z' : null,
});
const items: PartnerPortalCounterparty[] = [
    { counterpartyId: '1', name: 'Counterparty 1', userCount: 3, users: [user('a'), user('b')] },
    { counterpartyId: '2', name: 'Counterparty 2', userCount: 0, users: [] },
];
const global = { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } };

describe('partner portal access tab', () => {
    beforeEach(() => setLocale('en'));

    it('flattens the logins with their counterparty', () => {
        const rows = portalUserRows(items);
        expect(rows.map(r => [r.user.id, r.counterpartyName])).toEqual([
            ['a', 'Counterparty 1'],
            ['b', 'Counterparty 1'],
        ]);
    });

    it('summarises users, counterparties with access and partial reads', () => {
        expect(portalSummary(items, 2)).toEqual({
            users: 3,
            counterpartiesWithAccess: 1,
            hasActiveAccess: true,
            partial: false,
        });
        expect(portalSummary(items, 5).partial).toBe(true);
        expect(
            portalSummary([{ ...items[0], users: [user('a', false)], userCount: 1 }], 1)
                .hasActiveAccess,
        ).toBe(false);
    });

    it('shows the access state and counts', () => {
        const wrapper = mount(PartnerPortalSummary, {
            props: { summary: portalSummary(items, 2) },
            global,
        });
        expect(wrapper.text()).toContain('Portal access is active');
        expect(wrapper.get('[data-testid=portal-users-count]').text()).toBe('3');
    });

    it('lists users with phone and last login, and marks the user actions as in development', () => {
        const wrapper = mount(PartnerPortalUsers, {
            props: {
                partnerId: '7',
                rows: portalUserRows(items),
                counterparties: items,
                usersTotal: 3,
                failed: false,
                loading: false,
                hasMore: false,
            },
            global,
        });
        expect(wrapper.findAll('[data-testid=portal-user]')).toHaveLength(2);
        expect(wrapper.text().match(/In development/g)).toHaveLength(1);
        const [first, second] = wrapper.findAll('[data-testid=portal-user]');
        expect(first.get('[data-testid=portal-user-phone]').text()).toBe('+10000000000');
        expect(first.get('[data-testid=portal-user-last-login]').text()).not.toBe('Never');
        expect(second.get('[data-testid=portal-user-phone]').text()).toBe('—');
        expect(second.get('[data-testid=portal-user-last-login]').text()).toBe('Never');
        for (const b of wrapper.findAll('button')) expect(b.attributes('disabled')).toBeDefined();
        expect(wrapper.text()).toContain('1 more not shown');
    });
});
