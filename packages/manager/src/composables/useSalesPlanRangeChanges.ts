import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSalesPlanRangeChanges,
    fetchSalesPlanRangeSuggestions,
    type SalesPlanRangeChange,
    type SalesPlanRangeSuggestion,
} from '../api/salesPlans';

export interface SalesPlanRangeChangesState {
    changes: Ref<SalesPlanRangeChange[]>;
    suggestions: Ref<SalesPlanRangeSuggestion[]>;
    ticked: Ref<string[]>;
    allTicked: ComputedRef<boolean>;
    toggle: (id: string, on: boolean) => void;
    reload: () => void;
}

// The changes the draft must acknowledge before it goes up; suggestions are optional and never block.
export function useSalesPlanRangeChanges(
    planId: () => string | null,
    versionId: () => string | null,
    active: () => boolean,
): SalesPlanRangeChangesState {
    const changes = ref<SalesPlanRangeChange[]>([]);
    const suggestions = ref<SalesPlanRangeSuggestion[]>([]);
    const ticked = ref<string[]>([]);
    const { run } = useLatestRequest(
        async () => {
            const plan = planId();
            const version = versionId();
            if (!plan || !version || !active()) return { found: [], hints: [] };
            const found = await fetchSalesPlanRangeChanges(plan).catch((e: unknown) => {
                console.warn('[sales-plans] could not load the range changes:', e);
                return [];
            });
            const hints =
                found.length === 0
                    ? []
                    : await fetchSalesPlanRangeSuggestions(version).catch(() => []);
            return { found, hints };
        },
        result => {
            changes.value = result?.found ?? [];
            suggestions.value = result?.hints ?? [];
            ticked.value = ticked.value.filter(id => changes.value.some(c => c.id === id));
        },
    );
    const reload = (): void => void run();
    watch([planId, versionId, active], reload, { immediate: true });
    return {
        changes,
        suggestions,
        ticked,
        allTicked: computed(() => changes.value.every(c => ticked.value.includes(c.id))),
        toggle: (id, on) => {
            ticked.value = on
                ? [...new Set([...ticked.value, id])]
                : ticked.value.filter(x => x !== id);
        },
        reload,
    };
}
