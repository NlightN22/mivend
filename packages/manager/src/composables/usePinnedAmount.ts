import { ref, watch, type Ref } from 'vue';
import { fetchCompanyAssignments } from '../api/salesPlanAssignments';
import { monthOf } from '../utils/salesMonths';

// KPI -> amount assigned to the territory of the plan by the company plan of its month; what the API returns to the caller.
export function usePinnedAmounts(
    territoryId: () => string | null,
    periodStart: () => string | null,
): Ref<Record<string, number>> {
    const pins = ref<Record<string, number>>({});
    watch(
        [territoryId, periodStart],
        async ([territory, start]) => {
            pins.value = {};
            if (!territory || !start) return;
            try {
                const rows = await fetchCompanyAssignments(monthOf(start));
                const next: Record<string, number> = {};
                for (const row of rows) {
                    if (row.territoryId === territory) next[row.metric] = Number(row.amount);
                }
                pins.value = next;
            } catch (e) {
                console.warn('[sales-plans] could not load the assigned amount:', e);
            }
        },
        { immediate: true },
    );
    return pins;
}
