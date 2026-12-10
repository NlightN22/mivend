import { beforeEach, describe, expect, it, vi } from 'vitest';
import enPartners from '../../i18n/en/partners';
import ruPartners from '../../i18n/ru/partners';
import { AdminApiError } from '../../api/client';
import {
    addressSourceKey,
    defectKey,
    formatCoordinates,
    hasCoordinates,
    originKeys,
    searchSites,
} from '../../api/partnerSites';
import { partnerErrorKey } from '../../api/partners';

const api = vi.hoisted(() => ({
    fetch: vi.fn(),
    link: vi.fn(),
    unlink: vi.fn(),
    admin: vi.fn(),
}));
vi.mock('../../api/client', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/client')>()),
    adminApi: api.admin,
}));
vi.mock('../../api/partnerSites', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/partnerSites')>()),
    fetchPartnerSites: api.fetch,
    linkPartnerSite: api.link,
    unlinkPartnerSite: api.unlink,
}));

import { ref } from 'vue';
import { usePartnerSites } from '../../composables/usePartnerSites';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}
const get = (tree: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], tree);

describe('site labels', () => {
    it('maps every known code and falls back for an unknown one, in both languages', () => {
        for (const code of ['erp', 'geocoded', 'manual', 'legal', 'other']) {
            const key = addressSourceKey(code).replace('partners.', '');
            for (const tree of [enPartners, ruPartners])
                expect(typeof get(tree, key)).toBe('string');
        }
        for (const code of ['NO_ADDRESS', 'NO_LOCATION', 'INACTIVE', 'FUTURE']) {
            const key = defectKey(code).replace('partners.', '');
            for (const tree of [enPartners, ruPartners])
                expect(typeof get(tree, key)).toBe('string');
        }
        expect(addressSourceKey('other')).toBe('partners.sites.source.unknown');
    });

    it('keeps the site strings in step between ru and en', () => {
        expect(keys(ruPartners).sort()).toEqual(keys(enPartners).sort());
    });

    it('shows coordinates only when both exist and flags the missing ones by defect', () => {
        expect(formatCoordinates({ latitude: 55.1234567, longitude: 37.5 })).toBe(
            '55.12346, 37.50000',
        );
        expect(formatCoordinates({ latitude: null, longitude: 37 })).toBe('');
        expect(hasCoordinates({ defects: ['NO_LOCATION'] })).toBe(false);
        expect(hasCoordinates({ defects: [] })).toBe(true);
    });

    it('translates the site link refusals by code', () => {
        const err = (code: string): AdminApiError => new AdminApiError('x', { code });
        expect(partnerErrorKey(err('PARTNER_SITE_ALREADY_LINKED'), 'f')).toBe(
            'partners.errors.siteLinked',
        );
        expect(partnerErrorKey(err('PARTNER_SITE_NOT_LINKED'), 'f')).toBe(
            'partners.errors.siteNotLinked',
        );
        expect(partnerErrorKey(err('PARTNER_SITE_DERIVED'), 'f')).toBe(
            'partners.errors.siteDerived',
        );
        expect(partnerErrorKey(err('PARTNER_RETIRED'), 'f')).toBe('partners.errors.partnerRetired');
    });
});

describe('site origin', () => {
    it('names the origin by code, both for a site that is both, nothing outside a partner', () => {
        const keysOf = (origin: string | null, directlyLinked: boolean): string[] =>
            originKeys({ origin, directlyLinked }).map(k =>
                k.replace('partners.sites.origin.', ''),
            );
        expect(keysOf('counterparty', false)).toEqual(['counterparty']);
        expect(keysOf('direct', true)).toEqual(['direct']);
        expect(keysOf('counterparty', true)).toEqual(['counterparty', 'direct']);
        expect(keysOf(null, false)).toEqual([]);
        expect(keysOf('future', false)).toEqual([]);
        for (const key of originKeys({ origin: 'counterparty', directlyLinked: true })) {
            for (const tree of [enPartners, ruPartners])
                expect(typeof get(tree, key.replace('partners.', ''))).toBe('string');
        }
    });

    it('asks the picker search to leave out the sites of the open partner', async () => {
        api.admin.mockResolvedValueOnce({ siteSearch: [] });
        expect(await searchSites('depot', '7')).toEqual([]);
        expect(api.admin.mock.calls[0][1]).toEqual({ term: 'depot', excludePartnerId: '7' });
    });
});

describe('usePartnerSites', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.fetch.mockResolvedValue({ items: [{ siteId: '1' }], totalItems: 1 });
    });

    it('reloads after a link and reports a refusal by its translated key', async () => {
        const state = usePartnerSites(ref('7'));
        expect(await state.link('1')).toBe(true);
        expect(api.link).toHaveBeenCalledWith('7', '1');
        expect(api.fetch).toHaveBeenCalledTimes(1);
        api.link.mockRejectedValueOnce(
            new AdminApiError('x', { code: 'PARTNER_SITE_ALREADY_LINKED' }),
        );
        expect(await state.link('1')).toBe(false);
        expect(state.error.value).toBe('partners.errors.siteLinked');
    });

    it('falls back one page when the last row of a later page is unlinked', async () => {
        const state = usePartnerSites(ref('7'));
        state.page.value = 2;
        api.fetch.mockResolvedValueOnce({ items: [], totalItems: 10 });
        await state.unlink('3');
        expect(state.page.value).toBe(1);
    });
});
