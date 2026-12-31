import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchManagerPerformance, type ManagerPerformanceRow } from '../api/managerPerformance';

const currentMonth = (today: Date = new Date()): string =>
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

// The manager's plan lines of the current month; an empty list when none is visible to the caller.
export function useManagerPerformance(administratorId: () => string): {
    rows: Ref<ManagerPerformanceRow[]>;
    failed: Ref<boolean>;
} {
    const rows = ref<ManagerPerformanceRow[]>([]);
    const failed = ref(false);
    const { run } = useLatestRequest(
        async () => {
            try {
                return {
                    ok: true as const,
                    data: await fetchManagerPerformance(administratorId(), currentMonth()),
                };
            } catch (e) {
                console.warn('[manager-card] could not load the plan against fact:', e);
                return { ok: false as const, data: [] as ManagerPerformanceRow[] };
            }
        },
        result => {
            rows.value = result.data;
            failed.value = !result.ok;
        },
    );
    watch(administratorId, () => void run(), { immediate: true });
    return { rows, failed };
}
