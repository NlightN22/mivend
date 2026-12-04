import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type { TerritoryRulesPreview } from '../../api/territoryProductRules';

const previewTerritoryRules = vi.fn();
const setTerritoryRules = vi.fn();
vi.mock('../../api/territoryProduct', () => ({
    fetchTerritoryRules: vi.fn(async () => []),
    previewTerritoryRules: (...args: unknown[]) => previewTerritoryRules(...args),
    setTerritoryRules: (...args: unknown[]) => setTerritoryRules(...args),
}));

vi.mock('../../api/territories', async original => ({
    ...(await original<typeof import('../../api/territories')>()),
    fetchNextEffectiveDate: async () => '2027-01-01',
}));

import { useTerritoryRangeEditor } from '../../composables/useTerritoryRangeEditor';

const ok = (over: Partial<TerritoryRulesPreview> = {}): TerritoryRulesPreview => ({
    effectiveProducts: 1,
    pairs: 1,
    productsLimit: 10000,
    pairsLimit: 500000,
    overProductsLimit: false,
    overPairsLimit: false,
    conflictCount: 0,
    conflicts: [],
    ...over,
});
const flush = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(700);
};

describe('useTerritoryRangeEditor', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        previewTerritoryRules.mockReset();
        setTerritoryRules.mockReset();
    });
    afterEach(() => vi.useRealTimers());

    it('previews a pause after the change and keeps Save off until it is clean', async () => {
        previewTerritoryRules.mockResolvedValue(ok());
        const editor = useTerritoryRangeEditor(ref({ kind: 'territory' as const, id: '5' }));
        await editor.startEdit();
        editor.addRule(false);
        editor.drafts.value = [{ ...editor.drafts.value[0], manufacturerIds: ['7'] }];
        await vi.advanceTimersByTimeAsync(0);
        expect(editor.gate.value.reason).toBe('pending');
        expect(previewTerritoryRules).not.toHaveBeenCalled();
        await flush();
        expect(previewTerritoryRules).toHaveBeenCalledTimes(1);
        expect(editor.gate.value.allowed).toBe(true);
    });

    it('drops an older preview that arrives after a newer one', async () => {
        let resolveFirst: (v: TerritoryRulesPreview) => void = () => undefined;
        previewTerritoryRules
            .mockReturnValueOnce(new Promise(r => (resolveFirst = r)))
            .mockResolvedValueOnce(ok({ effectiveProducts: 2 }));
        const editor = useTerritoryRangeEditor(ref({ kind: 'territory' as const, id: '5' }));
        await editor.startEdit();
        editor.addRule(false);
        editor.drafts.value = [{ ...editor.drafts.value[0], manufacturerIds: ['7'] }];
        await flush();
        editor.drafts.value = [{ ...editor.drafts.value[0], manufacturerIds: ['7', '8'] }];
        await flush();
        resolveFirst(ok({ effectiveProducts: 99, overProductsLimit: true }));
        await vi.advanceTimersByTimeAsync(0);
        expect(editor.preview.value?.effectiveProducts).toBe(2);
        expect(editor.gate.value.allowed).toBe(true);
    });

    it('does not save over a limit and shows the server message when the save fails', async () => {
        previewTerritoryRules.mockResolvedValue(ok({ overPairsLimit: true }));
        const editor = useTerritoryRangeEditor(ref({ kind: 'territory' as const, id: '5' }));
        await editor.startEdit();
        editor.addRule(false);
        editor.drafts.value = [{ ...editor.drafts.value[0], manufacturerIds: ['7'] }];
        await flush();
        expect(await editor.save()).toBe(false);
        expect(setTerritoryRules).not.toHaveBeenCalled();

        previewTerritoryRules.mockResolvedValue(ok());
        editor.drafts.value = [{ ...editor.drafts.value[0], manufacturerIds: ['9'] }];
        await flush();
        setTerritoryRules.mockRejectedValue(new Error('Customer 1 holds 3 products'));
        expect(await editor.save()).toBe(false);
        expect(editor.saveError.value).toBe('Customer 1 holds 3 products');
        expect(editor.editing.value).toBe(true);
    });

    it('does not recount when a rule is only collapsed or opens an empty condition', async () => {
        previewTerritoryRules.mockResolvedValue(ok());
        const editor = useTerritoryRangeEditor(ref({ kind: 'territory' as const, id: '5' }));
        await editor.startEdit();
        editor.addRule(false);
        editor.update({ ...editor.drafts.value[0], manufacturerIds: ['7'] });
        await flush();
        expect(previewTerritoryRules).toHaveBeenCalledTimes(1);
        editor.update({ ...editor.drafts.value[0], collapsed: true, open: ['brands', 'groups'] });
        await flush();
        expect(previewTerritoryRules).toHaveBeenCalledTimes(1);
    });
});
