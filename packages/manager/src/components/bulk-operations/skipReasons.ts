import { fetchBulkBatchItems, type BulkBatchItem } from '../../api/bulkOperations';

const SCAN_PAGE_SIZE = 100;

// True when any skipped record of the batch carries the reason; pages until found or exhausted.
export async function hasSkipReason(
    uuid: string,
    outcome: 'skip' | 'skipped',
    field: 'previewReasonCode' | 'reasonCode',
    reason: string,
): Promise<boolean> {
    for (let page = 1; ; page += 1) {
        const chunk = await fetchBulkBatchItems(uuid, page, outcome, SCAN_PAGE_SIZE);
        if (chunk.items.some((i: BulkBatchItem) => i[field] === reason)) return true;
        if (page * SCAN_PAGE_SIZE >= chunk.totalItems || chunk.items.length === 0) return false;
    }
}
