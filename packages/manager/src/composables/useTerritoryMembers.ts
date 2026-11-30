import { onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchTerritoryMembers, type TerritoryMemberItem } from '../api/territories';

export interface TerritoryMembersState {
    items: Ref<TerritoryMemberItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    page: Ref<number>;
    pageSize: Ref<number>;
    includeClosed: Ref<boolean>;
    search: Ref<string>;
    selected: Ref<Set<string>>;
    reload: () => void;
}

// Selection holds counterparty ids of the shown page; the server closes a record by territory and counterparty.
export function useTerritoryMembers(territoryId: Ref<string>): TerritoryMembersState {
    const items = ref<TerritoryMemberItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const page = ref(1);
    const pageSize = ref(10);
    const includeClosed = ref(false);
    const search = ref('');
    const selected = ref(new Set<string>());

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchTerritoryMembers(territoryId.value, {
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                    includeClosed: includeClosed.value,
                    search: search.value.trim() || undefined,
                });
            } catch (e) {
                console.warn('[territories] could not load the members:', e);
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

    watch([includeClosed, search, pageSize, territoryId], () => {
        page.value = 1;
    });
    watch([includeClosed, search, pageSize, page, territoryId], () => {
        selected.value = new Set();
        reload();
    });
    onMounted(reload);

    return {
        items,
        totalItems,
        loading,
        failed,
        page,
        pageSize,
        includeClosed,
        search,
        selected,
        reload,
    };
}
