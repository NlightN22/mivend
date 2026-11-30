import { onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchTerritory, type TerritoryCardData } from '../api/territories';

export interface TerritoryCardState {
    territory: Ref<TerritoryCardData | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

export function useTerritoryCard(id: Ref<string>, skip = false): TerritoryCardState {
    const territory = ref<TerritoryCardData | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            if (skip) return { ok: true as const, value: null };
            try {
                return { ok: true as const, value: await fetchTerritory(id.value) };
            } catch (e) {
                console.warn('[territories] could not load the territory:', e);
                return { ok: false as const, value: null };
            }
        },
        result => {
            failed.value = !result.ok;
            territory.value = result.value;
        },
    );
    const reload = (): void => void run();
    watch(id, reload);
    onMounted(reload);
    return { territory, loading, failed, reload };
}
