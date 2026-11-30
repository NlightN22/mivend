import { onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchTerritoryPlans } from '../api/salesPlansList';
import type { SalesPlanListItem } from '../api/salesPlans';

export interface TerritoryPlansState {
    items: Ref<SalesPlanListItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reload: () => void;
}

export function useTerritoryPlans(territoryId: Ref<string>): TerritoryPlansState {
    const items = ref<SalesPlanListItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const page = ref(1);
    const pageSize = ref(10);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchTerritoryPlans(territoryId.value, page.value, pageSize.value);
            } catch (e) {
                console.warn('[territories] could not load the plans:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result?.items ?? [];
            totalItems.value = result?.totalItems ?? 0;
        },
    );
    const reload = (): void => void run();
    watch([pageSize, territoryId], () => {
        page.value = 1;
    });
    watch([pageSize, page, territoryId], reload);
    onMounted(reload);
    return { items, totalItems, loading, failed, page, pageSize, reload };
}
