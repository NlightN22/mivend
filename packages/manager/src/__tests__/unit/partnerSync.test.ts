import { describe, expect, it } from 'vitest';
import { partnerNavItems } from '../../composables/partnerNavItems';
import { parseInterval } from '../../composables/usePartnerSync';
import { AdminApiError } from '../../api/client';
import { syncErrorKey } from '../../api/partnerSync';
import en from '../../i18n/en/partnerSync';
import ru from '../../i18n/ru/partnerSync';

const keys = (value: unknown, prefix = ''): string[] =>
    Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

describe('partner sync page', () => {
    const t = (key: string): string => key;

    it('shows the sync entry only with ManagePartnerStructure', () => {
        const only = (...granted: string[]): string[] =>
            partnerNavItems(p => granted.includes(p), t).map(i => i.key);
        expect(only()).toEqual([]);
        expect(only('ReadPartners')).not.toContain('partnerSync');
        expect(only('ReadPartners', 'ManagePartnerStructure')).toContain('partnerSync');
        expect(only('ManagePartnerStructure')).toEqual(['partnerSync']);
    });

    it.each([
        ['5', 5],
        ['1440', 1440],
        ['15', 15],
        ['4', null],
        ['1441', null],
        ['7.5', null],
        ['', null],
        ['abc', null],
    ])('parses the interval %j as %s', (text, expected) => {
        expect(parseInterval(text)).toBe(expected);
    });

    it('maps the server refusals to translated messages and never shows a raw code', () => {
        expect(syncErrorKey(new AdminApiError('x', { code: 'PARTNER_SYNC_GROUP_UNKNOWN' }))).toBe(
            'partnerSync.errors.groupUnknown',
        );
        expect(syncErrorKey(new AdminApiError('x', { code: 'OTHER' }))).toBe(
            'partnerSync.errors.failed',
        );
        expect(syncErrorKey(new Error('boom'))).toBe('partnerSync.errors.failed');
    });

    it('has the same keys in both languages', () => {
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});
