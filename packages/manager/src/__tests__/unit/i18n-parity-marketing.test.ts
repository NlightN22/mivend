import { describe, expect, it } from 'vitest';
import enMarketing from '../../i18n/en/marketing';
import ruMarketing from '../../i18n/ru/marketing';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('marketing catalogues', () => {
    it('has the same keys in en and ru', () => {
        expect(keys(ruMarketing).sort()).toEqual(keys(enMarketing).sort());
    });
});
