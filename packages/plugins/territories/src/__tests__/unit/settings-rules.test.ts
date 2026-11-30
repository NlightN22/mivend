import { describe, expect, it } from 'vitest';

import { escalationLevel, readTerritorySettings } from '../../settings-rules';

describe('territory settings', () => {
    it('falls back to the defaults for missing or invalid values', () => {
        const defaults = { graceDays: 7, escalationDays: 7 };
        expect(readTerritorySettings(null)).toEqual(defaults);
        expect(readTerritorySettings({ territoryUnassignedGraceDays: 0 })).toEqual(defaults);
        expect(readTerritorySettings({ territoryUnassignedGraceDays: '3' })).toEqual(defaults);
        expect(readTerritorySettings({ territoryUnassignedGraceDays: 3 }).graceDays).toBe(3);
    });
});

describe('escalationLevel', () => {
    const settings = { graceDays: 7, escalationDays: 5 };

    it.each([
        [0, 0],
        [6, 0],
        [7, 1],
        [11, 1],
        [12, 2],
        [40, 2],
    ])('%i days without a territory is level %i', (days, level) => {
        expect(escalationLevel(days, settings)).toBe(level);
    });
});
