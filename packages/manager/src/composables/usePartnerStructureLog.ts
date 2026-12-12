import { onMounted, ref, watch, type Ref } from 'vue';
import {
    fetchActorNames,
    fetchStructureLog,
    type StructureLogEntry,
} from '../api/partnerStructure';

const DEFAULT_PAGE = 10;

export interface PartnerStructureLogState {
    items: Ref<StructureLogEntry[]>;
    actors: Ref<Map<string, string>>;
    totalItems: Ref<number>;
    page: Ref<number>;
    pageSize: number;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export function usePartnerStructureLog(
    partnerId: Ref<string>,
    pageSize = DEFAULT_PAGE,
): PartnerStructureLogState {
    const items = ref<StructureLogEntry[]>([]);
    const actors = ref(new Map<string, string>());
    const totalItems = ref(0);
    const page = ref(1);
    const loading = ref(false);
    const failed = ref(false);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            const result = await fetchStructureLog(
                partnerId.value,
                pageSize,
                (page.value - 1) * pageSize,
            );
            const ids = [
                ...new Set(result.items.map(i => i.actorAdministratorId).filter(Boolean)),
            ] as string[];
            actors.value = await fetchActorNames(ids).catch(() => new Map<string, string>());
            items.value = result.items;
            totalItems.value = result.totalItems;
        } catch (e) {
            console.warn('[partners] could not load the structure log:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    watch([partnerId, page], () => void reload());
    onMounted(reload);

    return { items, actors, totalItems, page, pageSize, loading, failed, reload };
}
