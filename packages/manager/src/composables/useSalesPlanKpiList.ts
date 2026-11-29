import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchKpis, setKpiActive, type SalesPlanKpi } from '../api/salesPlanKpis';

export type KpiView = 'all' | 'active' | 'inactive';

export interface SalesPlanKpiList {
    items: Ref<SalesPlanKpi[]>;
    visible: ComputedRef<SalesPlanKpi[]>;
    counts: ComputedRef<Record<KpiView, number>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    search: Ref<string>;
    view: Ref<KpiView>;
    reload: () => void;
    actionFailed: Ref<boolean>;
    toggleActive: (kpi: SalesPlanKpi) => Promise<void>;
}

// KPI definitions are a small dictionary the owner keeps: the server searches, the chips split the answer.
export function useSalesPlanKpiList(): SalesPlanKpiList {
    const items = ref<SalesPlanKpi[]>([]);
    const failed = ref(false);
    const search = ref('');
    const view = ref<KpiView>('all');
    const actionFailed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchKpis(true, search.value);
            } catch (e) {
                console.warn('[plan-kpis] could not load the KPIs:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result ?? [];
        },
    );
    const reload = (): void => void run();

    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(search, () => {
        clearTimeout(timer);
        timer = setTimeout(reload, 300);
    });
    onMounted(reload);

    const counts = computed(() => ({
        all: items.value.length,
        active: items.value.filter(k => k.active).length,
        inactive: items.value.filter(k => !k.active).length,
    }));
    const visible = computed(() =>
        items.value.filter(k => view.value === 'all' || k.active === (view.value === 'active')),
    );

    async function toggleActive(kpi: SalesPlanKpi): Promise<void> {
        actionFailed.value = false;
        try {
            await setKpiActive(kpi.code, !kpi.active);
            reload();
        } catch (e) {
            console.warn('[plan-kpis] could not change the KPI:', e);
            actionFailed.value = true;
        }
    }

    return {
        items,
        visible,
        counts,
        loading,
        failed,
        search,
        view,
        reload,
        actionFailed,
        toggleActive,
    };
}
