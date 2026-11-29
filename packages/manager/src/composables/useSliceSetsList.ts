import { onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSliceSets,
    type SalesSliceDimension,
    type SliceSet,
    SLICE_DIMENSIONS,
} from '../api/salesSlices';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface SliceSetsListState {
    items: Ref<SliceSet[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    search: Ref<string>;
    dimension: Ref<SalesSliceDimension | ''>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reload: () => void;
}

const URL_DEFAULTS = { search: '', dimension: '', pageSize: '20' };

// Search, dimension chip, page and page size live in the URL; the server pages and filters.
export function useSliceSetsList(): SliceSetsListState {
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, '');
    const state = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(state, page);
    const search = ref(state.search);
    const dimension = ref<SalesSliceDimension | ''>(
        SLICE_DIMENSIONS.find(d => d === state.dimension) ?? '',
    );
    const pageSize = ref(Number(state.pageSize) > 0 ? Number(state.pageSize) : 20);
    const items = ref<SliceSet[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchSliceSets({
                    search: search.value,
                    dimension: dimension.value,
                    page: page.value,
                    pageSize: pageSize.value,
                });
            } catch (e) {
                console.warn('[slice-sets] could not load the list:', e);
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

    watch([search, dimension, pageSize], () => {
        page.value = 1;
    });
    watch([search, dimension, pageSize, page], () => {
        reload();
        toQuery(
            { search: search.value, dimension: dimension.value, pageSize: String(pageSize.value) },
            page,
        );
    });
    onMounted(reload);

    return { items, totalItems, loading, failed, search, dimension, page, pageSize, reload };
}
