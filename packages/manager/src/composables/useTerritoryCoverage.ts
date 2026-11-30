import { computed, onMounted, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue';
import { useRoute } from 'vue-router';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { buildUnassignedColumns } from '../components/territories/unassignedColumns';
import {
    UNASSIGNED_SORT_FIELDS,
    fetchCoverageCards,
    fetchUnassigned,
    toUnassignedOptions,
    type CoverageCard,
    type UnassignedItem,
} from '../api/territoryCoverage';
import { useUrlSyncedState } from './useUrlSyncedState';

const URL_DEFAULTS = {
    channel: '',
    search: '',
    filters: '',
    sortField: 'daysWithout',
    sortDir: 'DESC',
    pageSize: '10',
};

export interface TerritoryCoverageState {
    cards: Ref<CoverageCard[]>;
    cardsFailed: Ref<boolean>;
    cardsLoading: Ref<boolean>;
    channels: ComputedRef<Array<{ id: string; name: string }>>;
    channelId: Ref<string>;
    search: Ref<string>;
    conditions: Ref<FilterCondition[]>;
    sort: Ref<{ field: string; dir: 'ASC' | 'DESC' }>;
    page: Ref<number>;
    pageSize: Ref<number>;
    items: Ref<UnassignedItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    reloadCards: () => Promise<void>;
}

// The card picks the channel and the department the list below shows; the list state lives in the URL.
export function useTerritoryCoverage(): TerritoryCoverageState {
    const filterColumns = toFilterColumns(buildUnassignedColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 'c');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);
    const route = useRoute();

    const cards = ref<CoverageCard[]>([]);
    const cardsFailed = ref(false);
    const cardsLoading = ref(true);
    const channelId = ref(url.channel);
    const search = ref(url.search);
    const conditions = shallowRef<FilterCondition[]>(
        conditionsFromQuery(url.filters, filterColumns),
    );
    const sort = ref({
        field: UNASSIGNED_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'daysWithout',
        dir: url.sortDir === 'ASC' ? ('ASC' as const) : ('DESC' as const),
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<UnassignedItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const channels = computed(() => {
        const seen = new Map<string, string>();
        for (const card of cards.value) seen.set(card.channelId, card.channelName);
        return [...seen].map(([id, name]) => ({ id, name }));
    });

    const { loading, run } = useLatestRequest(
        async () => {
            if (!channelId.value) return { items: [], totalItems: 0 };
            try {
                return await fetchUnassigned(channelId.value, {
                    ...toUnassignedOptions(search.value, conditions.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn(
                    '[territories] could not load the counterparties without a territory:',
                    e,
                );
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

    async function loadCards(): Promise<void> {
        cardsLoading.value = true;
        try {
            cards.value = await fetchCoverageCards();
            cardsFailed.value = false;
            reload();
            if (!channels.value.some(c => c.id === channelId.value)) {
                channelId.value = channels.value[0]?.id ?? '';
            }
        } catch (e) {
            console.warn('[territories] could not load the coverage:', e);
            cardsFailed.value = true;
        } finally {
            cardsLoading.value = false;
        }
    }

    watch([channelId, search, conditions, sort, pageSize], () => {
        page.value = 1;
    });
    watch([channelId, search, conditions, sort, pageSize, page], () => {
        reload();
        toQuery(
            {
                channel: channelId.value,
                search: search.value,
                filters: conditionsToQuery(conditions.value),
                sortField: sort.value.field,
                sortDir: sort.value.dir,
                pageSize: String(pageSize.value),
            },
            page,
        );
    });

    watch(
        () => route.query.cchannel,
        value => {
            if (typeof value === 'string' && value !== channelId.value) channelId.value = value;
        },
    );

    onMounted(() => void loadCards());

    return {
        cards,
        cardsFailed,
        cardsLoading,
        channels,
        channelId,
        search,
        conditions,
        sort,
        page,
        pageSize,
        items,
        totalItems,
        loading,
        failed,
        reload,
        reloadCards: loadCards,
    };
}
