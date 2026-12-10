import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchItems = vi.hoisted(() => vi.fn());
vi.mock('../../api/bulkOperations', () => ({ fetchBulkBatchItems: fetchItems }));

import { hasSkipReason, useSkipReasonProbe } from '../../components/bulk-operations/skipReasons';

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

describe('useSkipReasonProbe', () => {
    it('scans once per uuid and keeps a found result', async () => {
        const { found, probe } = useSkipReasonProbe();
        const scan = vi.fn().mockResolvedValue(true);
        await probe('a', true, scan);
        await probe('a', true, scan);
        expect(scan).toHaveBeenCalledTimes(1);
        expect(found.value).toBe(true);
    });

    it('does not scan while disabled, then scans when enabled', async () => {
        const { found, probe } = useSkipReasonProbe();
        const scan = vi.fn().mockResolvedValue(false);
        await probe('a', false, scan);
        expect(scan).not.toHaveBeenCalled();
        await probe('a', true, scan);
        expect(scan).toHaveBeenCalledTimes(1);
        expect(found.value).toBe(false);
    });

    it('drops a response of a previous uuid and resets the flag', async () => {
        const { found, probe } = useSkipReasonProbe();
        let release: (v: boolean) => void = () => {};
        const slow = new Promise<boolean>(r => (release = r));
        const first = probe('a', true, () => slow);
        await probe('b', true, () => Promise.resolve(false));
        release(true);
        await first;
        expect(found.value).toBe(false);
    });
});
