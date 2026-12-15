import { ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchRebateSettlementLines, type RebateSettlementLine } from '../api/rebate';

export const SETTLEMENT_LINES_PAGE_SIZE = 50;

// A settlement holds up to 100 000 lines, so the table reads one server page at a time.
export function useRebateSettlementLines(uuid: Ref<string>): {
    lines: ShallowRef<RebateSettlementLine[]>;
    total: Ref<number>;
    page: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
} {
    const lines = shallowRef<RebateSettlementLine[]>([]);
    const total = ref(0);
    const page = ref(1);
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (id: string, current: number) => {
            try {
                return await fetchRebateSettlementLines(
                    id,
                    SETTLEMENT_LINES_PAGE_SIZE,
                    (current - 1) * SETTLEMENT_LINES_PAGE_SIZE,
                );
            } catch (e) {
                console.warn('[commercial-terms] could not load the settlement lines:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            lines.value = result?.items ?? [];
            total.value = result?.totalItems ?? 0;
        },
    );
    const reload = (): void => {
        cancel();
        void run(uuid.value, page.value);
    };
    watch(uuid, () => {
        page.value = 1;
        reload();
    });
    watch(page, reload);
    reload();
    return { lines, total, page, loading, failed, reload };
}
