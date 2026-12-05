import { computed, onMounted, ref, type Ref } from 'vue';
import {
    PLAN_STATE_VIEWS,
    fetchOutsideCustomers,
    fetchPlanCoverage,
    fetchPlanStates,
    planStateCounts,
    type CoverageType,
    type OutsideCustomer,
    type PlanCoverageSummary,
    type PlanStateCounts,
    type PlanStateItem,
    type PlanStateView,
} from '../api/planCoverage';
import {
    buildOutsideColumns,
    buildPlanStateColumns,
    outsideField,
} from '../components/territories/planCoverageColumns';
import { usePlanCoverageList, type PlanCoverageListState } from './usePlanCoverageList';

export interface PlanCoverageState {
    summary: Ref<PlanCoverageSummary | null>;
    summaryFailed: Ref<boolean>;
    counts: Ref<PlanStateCounts | null>;
    view: Ref<PlanStateView>;
    states: PlanCoverageListState<PlanStateItem>;
    outside: PlanCoverageListState<OutsideCustomer>;
    reloadSummary: () => Promise<void>;
}

export function usePlanCoverage(type: CoverageType): PlanCoverageState {
    const states = usePlanCoverageList<PlanStateItem>({
        urlPrefix: 'ps',
        columns: buildPlanStateColumns(type),
        defaultSort: { field: outsideField(type), dir: 'DESC' },
        views: PLAN_STATE_VIEWS,
        fetch: (query, chip) => fetchPlanStates(type, query, chip as PlanStateView),
    });
    const view = states.view as Ref<PlanStateView>;
    const outside = usePlanCoverageList<OutsideCustomer>({
        urlPrefix: 'po',
        columns: buildOutsideColumns(type),
        defaultSort:
            type === 'product'
                ? { field: 'outsidePairs', dir: 'DESC' }
                : { field: 'since', dir: 'DESC' },
        fetch: query => fetchOutsideCustomers(type, query),
    });

    const summary = ref<PlanCoverageSummary | null>(null);
    const summaryFailed = ref(false);
    const counts = computed(() => (summary.value ? planStateCounts(summary.value) : null));
    async function reloadSummary(): Promise<void> {
        try {
            summary.value = await fetchPlanCoverage(type);
            summaryFailed.value = false;
        } catch (e) {
            console.warn('[plan coverage] could not load the summary:', e);
            summaryFailed.value = true;
        }
    }
    onMounted(() => void reloadSummary());

    return { summary, summaryFailed, counts, view, states, outside, reloadSummary };
}
