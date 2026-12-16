import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    ERP_ANOMALIES_PAGE,
    fetchRebateErpAnomalies,
    fetchRebateErpSummary,
    type RebateErpAnomaly,
    type RebateErpSummary,
} from '../api/rebateErp';
import type { Ownership } from '../api/ownership';

export interface RebateErpExchangeState {
    summary: Ref<RebateErpSummary | null>;
    anomalies: Ref<RebateErpAnomaly[]>;
    totalAnomalies: Ref<number>;
    page: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

// Read only: the ERP answer is shown, never waited for; the block follows the registry's ownership switch.
export function useRebateErpExchange(ownership: Ref<Ownership>): RebateErpExchangeState {
    const summary = ref<RebateErpSummary | null>(null);
    const anomalies = ref<RebateErpAnomaly[]>([]);
    const totalAnomalies = ref(0);
    const page = ref(1);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                const [sum, list] = await Promise.all([
                    fetchRebateErpSummary(ownership.value),
                    fetchRebateErpAnomalies(ownership.value, (page.value - 1) * ERP_ANOMALIES_PAGE),
                ]);
                return { sum, list };
            } catch (e) {
                console.warn('[commercial-terms] could not load the ERP exchange:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            summary.value = result?.sum ?? null;
            anomalies.value = result?.list.items ?? [];
            totalAnomalies.value = result?.list.totalItems ?? 0;
        },
    );
    const reload = (): void => void run();
    watch(ownership, () => {
        page.value = 1;
        reload();
    });
    watch(page, reload);
    reload();
    return { summary, anomalies, totalAnomalies, page, loading, failed, reload };
}
