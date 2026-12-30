import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';

const fetchGaps = vi.fn();
let failing = false;
vi.mock('../../api/creditTermGaps', () => ({
    fetchCreditTermGaps: (...args: unknown[]) =>
        failing ? Promise.reject(new Error('down')) : fetchGaps(...args),
}));

import { usePartnerCreditGapCount } from '../../composables/usePartnerCreditGapCount';

describe('usePartnerCreditGapCount', () => {
    beforeEach(() => {
        fetchGaps.mockReset();
        failing = false;
    });

    it('counts the gaps of one partner without loading rows', async () => {
        fetchGaps.mockResolvedValue({ items: [], totalItems: 3 });
        const count = usePartnerCreditGapCount(
            () => '7',
            () => true,
        );
        await flushPromises();
        expect(count.value).toBe(3);
        expect(fetchGaps).toHaveBeenCalledWith({ partnerId: { in: ['7'] } }, 0, 0);
    });

    it('does not ask without the credit right', async () => {
        const count = usePartnerCreditGapCount(
            () => '7',
            () => false,
        );
        await flushPromises();
        expect([count.value, fetchGaps.mock.calls.length]).toEqual([0, 0]);
    });

    it('shows no count when the read fails', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        failing = true;
        const count = usePartnerCreditGapCount(
            () => '7',
            () => true,
        );
        await flushPromises();
        expect([count.value, warn.mock.calls.length]).toEqual([0, 1]);
    });
});
