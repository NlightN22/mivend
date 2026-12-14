// @vitest-environment jsdom
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PartnerSiteRow from '../../components/partners/PartnerSiteRow.vue';
import type { PartnerSiteItem } from '../../api/partnerSites';
import { i18n } from '../../i18n';

const site = (over: Partial<PartnerSiteItem>): PartnerSiteItem =>
    ({
        siteId: '1',
        number: '1000001',
        name: 'Depot',
        counterpartyId: '5',
        counterpartyName: 'Owner',
        address: 'Main street 1',
        latitude: 10,
        longitude: 20,
        addressSource: 'erp',
        locationConfirmed: false,
        lastCheckedAt: null,
        isActive: true,
        defects: [],
        validFrom: '2026-01-01',
        origin: 'counterparty',
        directlyLinked: false,
        ...over,
    }) as PartnerSiteItem;

const row = (over: Partial<PartnerSiteItem>, canEdit = true): VueWrapper =>
    mount(PartnerSiteRow, {
        props: { partnerId: '3', site: site(over), canEdit },
        global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    });
const unlinkButton = (wrapper: VueWrapper): boolean =>
    wrapper.findAll('button').some(b => b.text() === i18n.global.t('partners.sites.remove'));

describe('partner site row', () => {
    it.each(['ru', 'en'] as const)(
        'labels the origin and hides Unlink for a derived-only site (%s)',
        locale => {
            i18n.global.locale.value = locale;
            const wrapper = row({ origin: 'counterparty', directlyLinked: false });
            expect(wrapper.text()).toContain(i18n.global.t('partners.sites.origin.counterparty'));
            expect(wrapper.text()).not.toContain(i18n.global.t('partners.sites.origin.direct'));
            expect(unlinkButton(wrapper)).toBe(false);
        },
    );

    it('offers Unlink for a direct link and emits the site', async () => {
        const wrapper = row({ origin: 'direct', directlyLinked: true });
        expect(wrapper.text()).toContain(i18n.global.t('partners.sites.origin.direct'));
        expect(wrapper.text()).not.toContain(i18n.global.t('partners.sites.origin.counterparty'));
        await wrapper.findAll('button').at(-1)!.trigger('click');
        expect(wrapper.emitted('unlink')?.[0]).toEqual([
            site({ origin: 'direct', directlyLinked: true }),
        ]);
    });

    it('shows both labels and Unlink for a site that is both', () => {
        const wrapper = row({ origin: 'counterparty', directlyLinked: true });
        for (const key of ['counterparty', 'direct'])
            expect(wrapper.text()).toContain(i18n.global.t(`partners.sites.origin.${key}`));
        expect(unlinkButton(wrapper)).toBe(true);
    });

    it('opens the owning counterparty inside the partner', () => {
        const wrapper = row({ counterpartyId: '5' });
        expect(wrapper.findComponent(RouterLinkStub).props('to')).toBe(
            '/partners/3/counterparties/5',
        );
    });

    it('never offers Unlink without the edit right', () => {
        expect(unlinkButton(row({ origin: 'direct', directlyLinked: true }, false))).toBe(false);
    });
});
