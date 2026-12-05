import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useRoute } from 'vue-router';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    TOTAL_VIEWS,
    fetchCustomerTotals,
    fetchTotalLevel,
    fetchTotalMetrics,
    type CustomerTotal,
    type TotalLevel,
    type TotalPeriodInput,
    type TotalView,
} from '../api/customerPlanTotals';
import { buildCustomerTotalColumns } from '../components/plan-totals/planTotalColumns';
import {
    PERIOD_KINDS,
    isPeriodValue,
    periodRange,
    periodValueOf,
    type PeriodKind,
} from '../utils/totalPeriod';
import { usePlanCoverageList, type PlanCoverageListState } from './usePlanCoverageList';
import { useUrlSyncedState } from './useUrlSyncedState';

export const CHILDREN_PAGE = 10;
const DEFAULTS = { kind: 'month', period: '', metric: '', basis: 'orders', person: '' };

export interface CustomerTotalsPageState {
    kind: Ref<PeriodKind>;
    value: Ref<string>;
    metric: Ref<string>;
    basis: Ref<'orders' | 'sales'>;
    person: Ref<string>;
    metrics: Ref<Array<{ code: string; name: string }>>;
    period: ComputedRef<TotalPeriodInput | null>;
    level: Ref<TotalLevel | null>;
    levelLoading: Ref<boolean>;
    failed: Ref<boolean>;
    childPage: Ref<number>;
    customers: PlanCoverageListState<CustomerTotal>;
    reload: () => void;
}

// Period, KPI, basis and the chosen person live in the URL, so a level of the totals is a link.
export function useCustomerTotalsPage(): CustomerTotalsPageState {
    const route = useRoute();
    const { fromQuery, toQuery } = useUrlSyncedState(DEFAULTS, '');
    const url = { ...DEFAULTS };
    const urlPage = ref(1);
    fromQuery(url, urlPage);

    const kind = ref<PeriodKind>(PERIOD_KINDS.find(k => k === url.kind) ?? 'month');
    const value = ref(
        isPeriodValue(kind.value, url.period) ? url.period : periodValueOf(kind.value, new Date()),
    );
    const metric = ref(url.metric);
    const basis = ref<'orders' | 'sales'>(url.basis === 'sales' ? 'sales' : 'orders');
    const person = ref(url.person);
    const metrics = ref<Array<{ code: string; name: string }>>([]);
    const metricsFailed = ref(false);
    const period = computed<TotalPeriodInput | null>(() =>
        metric.value
            ? { ...periodRange(kind.value, value.value), metric: metric.value, basis: basis.value }
            : null,
    );

    const customers = usePlanCoverageList<CustomerTotal>({
        urlPrefix: 'ct',
        columns: buildCustomerTotalColumns(),
        defaultSort: { field: 'total', dir: 'DESC' },
        views: TOTAL_VIEWS,
        fetch: async (query, view) =>
            period.value
                ? fetchCustomerTotals(period.value, person.value, query, view as TotalView)
                : { items: [], totalItems: 0 },
    });

    const level = ref<TotalLevel | null>(null);
    const levelFailed = ref(false);
    const childPage = ref(1);
    const { loading: levelLoading, run } = useLatestRequest(
        async () => {
            if (!period.value) return undefined;
            try {
                return await fetchTotalLevel(period.value, person.value, {
                    skip: (childPage.value - 1) * CHILDREN_PAGE,
                    take: CHILDREN_PAGE,
                });
            } catch (e) {
                console.warn('[plan totals] could not load the level:', e);
                return null;
            }
        },
        loaded => {
            if (loaded === undefined) return;
            levelFailed.value = loaded === null;
            level.value = loaded;
        },
    );

    async function loadMetrics(): Promise<void> {
        try {
            metrics.value = await fetchTotalMetrics();
            metricsFailed.value = false;
            if (!metrics.value.some(m => m.code === metric.value)) {
                metric.value =
                    metrics.value.find(m => m.code === 'turnover')?.code ??
                    metrics.value[0]?.code ??
                    '';
            } else if (period.value) {
                void run();
                customers.reload();
            }
        } catch (e) {
            console.warn('[plan totals] could not load the KPIs:', e);
            metricsFailed.value = true;
        }
    }

    function restart(): void {
        level.value = null;
        childPage.value = 1;
        void run();
        customers.page.value = 1;
        customers.reload();
    }
    watch([period, person], restart);
    watch(childPage, () => void run());
    watch([kind, value, metric, basis, person], () => {
        toQuery(
            {
                kind: kind.value,
                period: value.value,
                metric: metric.value,
                basis: basis.value,
                person: person.value,
            },
            urlPage,
        );
    });
    watch(kind, next => {
        if (!isPeriodValue(next, value.value)) value.value = periodValueOf(next, new Date());
    });
    watch(
        () => route.query.person,
        next => {
            person.value = typeof next === 'string' ? next : '';
        },
    );
    onMounted(() => void loadMetrics());

    return {
        kind,
        value,
        metric,
        basis,
        person,
        metrics,
        period,
        level,
        levelLoading,
        failed: computed(() => levelFailed.value || metricsFailed.value),
        childPage,
        customers,
        reload: () => {
            if (metrics.value.length === 0) void loadMetrics();
            else restart();
        },
    };
}
