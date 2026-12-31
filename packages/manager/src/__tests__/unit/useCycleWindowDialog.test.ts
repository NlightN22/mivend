import { describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '../../api/client';

const save = vi.fn();
vi.mock('../../api/cycleWindows', () => ({
    saveCycleWindow: (...a: unknown[]) => save(...a),
    removeCycleWindow: vi.fn(),
}));
import { useCycleWindowDialog } from '../../composables/useCycleWindowDialog';

const scope = {
    territoryId: 't1',
    partnerId: 'p1',
    metric: 'revenue',
    planMonth: '2027-01-01',
    existing: null,
};

describe('useCycleWindowDialog', () => {
    it('sends whole months, minor units and the expected month only for that method', async () => {
        const d = useCycleWindowDialog(scope);
        d.target.value = '300';
        d.count.value = '3';
        d.method.value = 'even';
        d.expectedMonth.value = '2027-02-01';
        expect(await d.save()).toBe(true);
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                startMonth: '2027-01-01',
                endMonth: '2027-03-01',
                target: 30000,
                expectedMonth: null,
            }),
        );
    });
    it('keeps the typed backend code for translation', async () => {
        save.mockRejectedValueOnce(new AdminApiError('English', { code: 'CYCLE_WINDOW_OVERLAP' }));
        const d = useCycleWindowDialog(scope);
        d.target.value = '10';
        expect(await d.save()).toBe(false);
        expect(d.errorCode.value).toBe('CYCLE_WINDOW_OVERLAP');
    });
});
