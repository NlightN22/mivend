import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '../../api/client';

const refreshCall = vi.hoisted(() => vi.fn());
vi.mock('../../api/salesPlans', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlans')>()),
    refreshSalesPlanComposition: refreshCall,
}));

import { useCompositionRefresh } from '../../composables/useCompositionRefresh';

const refusal = new AdminApiError('drops lines', {
    code: 'COMPOSITION_DROPS_LINES',
    confirmation: 'token',
    total: 1,
    dropped: [{ kind: 'customer', subjectId: 'c1', metric: 'turnover', amount: 500 }],
});

describe('useCompositionRefresh', () => {
    beforeEach(() => refreshCall.mockReset());

    it('holds the refused loss for a confirmation and sends exactly it back', async () => {
        refreshCall.mockRejectedValueOnce(refusal).mockResolvedValueOnce(undefined);
        const state = useCompositionRefresh();
        await state.refresh('7');
        expect(state.pending.value).toMatchObject({ confirmation: 'token', total: 1 });
        await state.refresh('7', 'token');
        expect(refreshCall).toHaveBeenLastCalledWith('7', 'token');
        expect(state.pending.value).toBeNull();
    });

    it('passes any other failure on', async () => {
        refreshCall.mockRejectedValueOnce(new AdminApiError('locked', { code: 'OTHER' }));
        await expect(useCompositionRefresh().refresh('7')).rejects.toThrow('locked');
    });
});
