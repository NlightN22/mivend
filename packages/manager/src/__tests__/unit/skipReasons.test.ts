import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchItems = vi.hoisted(() => vi.fn());
vi.mock('../../api/bulkOperations', () => ({ fetchBulkBatchItems: fetchItems }));

import { hasSkipReason } from '../../components/bulk-operations/skipReasons';

const item = (previewReasonCode: string | null) => ({ previewReasonCode, reasonCode: null });

describe('hasSkipReason', () => {
    beforeEach(() => fetchItems.mockReset());

    it('is false when the skips carry other reasons only', async () => {
        fetchItems.mockResolvedValue({ items: [item('inn_missing')], totalItems: 1 });
        expect(await hasSkipReason('b', 'skip', 'previewReasonCode', 'no_partner')).toBe(false);
    });

    it('is false without any skip', async () => {
        fetchItems.mockResolvedValue({ items: [], totalItems: 0 });
        expect(await hasSkipReason('b', 'skip', 'previewReasonCode', 'no_partner')).toBe(false);
    });

    it('finds the reason on a later page', async () => {
        fetchItems
            .mockResolvedValueOnce({ items: [item('inn_missing')], totalItems: 101 })
            .mockResolvedValueOnce({ items: [item('no_partner')], totalItems: 101 });
        expect(await hasSkipReason('b', 'skip', 'previewReasonCode', 'no_partner')).toBe(true);
        expect(fetchItems).toHaveBeenNthCalledWith(2, 'b', 2, 'skip', 100);
    });

    it('reads the run reason field for the skipped outcome', async () => {
        fetchItems.mockResolvedValue({
            items: [{ previewReasonCode: null, reasonCode: 'no_partner' }],
            totalItems: 1,
        });
        expect(await hasSkipReason('b', 'skipped', 'reasonCode', 'no_partner')).toBe(true);
    });
});
