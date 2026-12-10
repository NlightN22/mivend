import { ref, type Ref } from 'vue';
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

export interface SkipReasonProbe {
    found: Ref<boolean>;
    probe: (uuid: string, enabled: boolean, scan: () => Promise<boolean>) => Promise<void>;
}

// Scans once per batch uuid, keeps a found result, and drops a response that is no longer current.
export function useSkipReasonProbe(): SkipReasonProbe {
    const found = ref(false);
    let currentUuid = '';
    let done = false;
    let token = 0;

    async function probe(
        uuid: string,
        enabled: boolean,
        scan: () => Promise<boolean>,
    ): Promise<void> {
        if (uuid !== currentUuid) {
            currentUuid = uuid;
            done = false;
            found.value = false;
            token += 1;
        }
        if (!enabled || done) return;
        done = true;
        const mine = ++token;
        const result = await scan();
        if (mine === token) found.value = result;
        else if (uuid === currentUuid) done = false;
    }

    return { found, probe };
}
