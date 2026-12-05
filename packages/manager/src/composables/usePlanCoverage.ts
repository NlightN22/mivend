import { onMounted, ref, watch, type Ref } from 'vue';
import {
    PLAN_STATE_VIEWS,
    fetchOutsideCustomers,
    fetchPlanCoverage,
    fetchPlanStateCounts,
    fetchPlanStates,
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
import { useUrlSyncedState } from './useUrlSyncedState';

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
    const { fromQuery, toQuery } = useUrlSyncedState({ view: 'all' }, 'ps');
    const url = { view: 'all' };
    const unused = ref(1);
    fromQuery(url, unused);
    const view = ref<PlanStateView>(PLAN_STATE_VIEWS.find(v => v === url.view) ?? 'all');

    const states = usePlanCoverageList<PlanStateItem>({
        urlPrefix: 'ps',
        columns: buildPlanStateColumns(type),
        defaultSort: { field: outsideField(type), dir: 'DESC' },
        fetch: query => fetchPlanStates(type, query, view.value),
    });
    const outside = usePlanCoverageList<OutsideCustomer>({
        urlPrefix: 'po',
        columns: buildOutsideColumns(type),
        defaultSort:
            type === 'product'
                ? { field: 'outsidePairs', dir: 'DESC' }
                : { field: 'since', dir: 'DESC' },
        fetch: query => fetchOutsideCustomers(type, query),
    });

    watch(view, value => {
        toQuery({ view: value }, unused);
        if (states.page.value === 1) states.reload();
        else states.page.value = 1;
    });

    const summary = ref<PlanCoverageSummary | null>(null);
    const summaryFailed = ref(false);
    const counts = ref<PlanStateCounts | null>(null);
    async function reloadSummary(): Promise<void> {
        try {
            [summary.value, counts.value] = await Promise.all([
                fetchPlanCoverage(type),
                fetchPlanStateCounts(type),
            ]);
            summaryFailed.value = false;
        } catch (e) {
            console.warn('[plan coverage] could not load the summary:', e);
            summaryFailed.value = true;
        }
    }
    onMounted(() => void reloadSummary());

    return { summary, summaryFailed, counts, view, states, outside, reloadSummary };
}
