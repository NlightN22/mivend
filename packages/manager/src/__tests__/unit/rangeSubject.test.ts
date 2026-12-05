import { beforeEach, describe, expect, it, vi } from 'vitest';

const { territory, control, slice } = vi.hoisted(() => ({
    slice: {
        fetchSliceRules: vi.fn(async () => []),
        previewSliceRules: vi.fn(async () => ({})),
        setSliceRules: vi.fn(async () => undefined),
        fetchSliceDraftProducts: vi.fn(async () => ({ items: [], totalItems: 0 })),
        fetchSliceProducts: vi.fn(async () => ({ items: [], totalItems: 0 })),
        fetchSliceRuleDates: vi.fn(async () => ({
            earliestStart: '2027-02-01',
            defaultStart: '2027-02-01',
        })),
    },
    territory: {
        fetchTerritoryRules: vi.fn(async () => []),
        previewTerritoryRules: vi.fn(async () => ({})),
        setTerritoryRules: vi.fn(async () => undefined),
        fetchDraftProducts: vi.fn(async () => ({ items: [], totalItems: 0 })),
    },
    control: {
        fetchControlRules: vi.fn(async () => []),
        previewControlRules: vi.fn(async () => ({})),
        setControlRules: vi.fn(async () => undefined),
        fetchControlDraftProducts: vi.fn(async () => ({ items: [], totalItems: 0 })),
    },
}));
vi.mock('../../api/territoryProduct', () => territory);
vi.mock('../../api/territoryProductControl', () => control);
vi.mock('../../api/sliceRules', () => slice);
vi.mock('../../api/territories', () => ({ fetchNextEffectiveDate: async () => '2027-01-01' }));

import { rangeApi } from '../../api/rangeSubject';

const page = { search: '', skip: 0, take: 20 };

describe('rangeApi', () => {
    beforeEach(() => {
        for (const fn of [...Object.values(territory), ...Object.values(control)]) fn.mockClear();
    });

    it('routes a territory subject to the territory operations keyed by its id', async () => {
        const api = rangeApi({ kind: 'territory', id: '5' });
        await api.fetchRules();
        await api.preview([], '2026-01-01');
        await api.set([], '');
        await api.products([], '', page);
        expect(territory.fetchTerritoryRules).toHaveBeenCalledWith('5');
        // The server dates a territory change: no day is sent.
        expect(territory.previewTerritoryRules).toHaveBeenCalledWith('5', []);
        expect(territory.setTerritoryRules).toHaveBeenCalledWith('5', []);
        expect(territory.fetchDraftProducts).toHaveBeenCalledWith('5', [], page);
        expect(await api.nextDate?.()).toBe('2027-01-01');
        expect(control.fetchControlRules).not.toHaveBeenCalled();
    });

    it('routes a channel subject to the control operations keyed by the channel id', async () => {
        const api = rangeApi({ kind: 'channel', id: '9' });
        expect(api.nextDate).toBeUndefined();
        await api.fetchRules();
        await api.preview([], '');
        await api.set([], '2026-02-01');
        await api.products([], '', page);
        expect(control.fetchControlRules).toHaveBeenCalledWith('9');
        expect(control.previewControlRules).toHaveBeenCalledWith('9', [], '');
        expect(control.setControlRules).toHaveBeenCalledWith('9', [], '2026-02-01');
        expect(control.fetchControlDraftProducts).toHaveBeenCalledWith('9', [], '', page);
        expect(territory.setTerritoryRules).not.toHaveBeenCalled();
    });

    it('routes a product set to its rule operations, dated by whole months', async () => {
        const api = rangeApi({ kind: 'sliceSet', id: '9' });
        await api.set([], '2027-03-01');
        await api.products([], '2027-03-01', page);
        await api.savedProducts?.(page);
        expect(await api.nextDate?.()).toBe('2027-02-01');
        expect(await api.earliestDate?.()).toBe('2027-02-01');
        expect(slice.setSliceRules).toHaveBeenCalledWith('9', [], '2027-03-01');
        expect(slice.fetchSliceDraftProducts).toHaveBeenCalledWith('9', [], '2027-03-01', page);
        expect(slice.fetchSliceProducts).toHaveBeenCalledWith('9', page);
        expect(territory.setTerritoryRules).not.toHaveBeenCalled();
    });
});
