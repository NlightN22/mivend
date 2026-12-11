import { describe, expect, it } from 'vitest';

import { clampSyncInterval, isValidSyncInterval } from '../../sync/partner-sync-settings-rules';

describe('sync interval', () => {
    it.each([5, 15, 1440])('accepts %d minutes', minutes => {
        expect(isValidSyncInterval(minutes)).toBe(true);
    });

    it.each([4, 0, -5, 1441, 7.5, Number.NaN])('refuses %s', minutes => {
        expect(isValidSyncInterval(minutes)).toBe(false);
    });

    it('clamps a stored value into the range and defaults a missing one', () => {
        expect(clampSyncInterval(1)).toBe(5);
        expect(clampSyncInterval(99999)).toBe(1440);
        expect(clampSyncInterval(30)).toBe(30);
        expect(clampSyncInterval(null)).toBe(15);
        expect(clampSyncInterval(undefined)).toBe(15);
    });
});
