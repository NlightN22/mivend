import { onMounted, ref, type Ref } from 'vue';
import { fetchTerritories } from '../api/territoriesList';

export const CREATE_TERRITORY_ROWS = 200;

export interface CreateTerritoryOption {
    value: string;
    label: string;
}

// The caller's active territories as the server scopes them; a plan is created for one of them.
export function useCreatePlanTerritories(): {
    options: Ref<CreateTerritoryOption[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
} {
    const options = ref<CreateTerritoryOption[]>([]);
    const loading = ref(true);
    const failed = ref(false);
    onMounted(async () => {
        try {
            const page = await fetchTerritories({
                take: CREATE_TERRITORY_ROWS,
                sort: { name: 'ASC' },
                filter: { status: { eq: 'active' } },
            });
            options.value = page.items.map(row => ({
                value: row.id,
                label: row.channelName ? `${row.name} · ${row.channelName}` : row.name,
            }));
        } catch (e) {
            console.warn('[sales-plans] could not load the territories:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    });
    return { options, loading, failed };
}
