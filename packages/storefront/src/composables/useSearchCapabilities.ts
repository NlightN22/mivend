import { computed, ref, type Ref } from 'vue';
import { shopApi } from '../api/client';
import { SearchCapabilitiesDocument } from '../api/generated/graphql';
import { toSortOptions, type SortOption } from './search-sort';

const sortKeys = ref<string[]>(['relevance']);
const sortOptions = computed(() => toSortOptions(sortKeys.value));
const priceRange = ref(false);
const typedCharacteristicFilters = ref(false);
let loading: Promise<void> | null = null;

async function fetchCapabilities(): Promise<void> {
    try {
        const { searchCapabilities } = await shopApi(SearchCapabilitiesDocument, {});
        sortKeys.value = searchCapabilities.sortKeys;
        priceRange.value = searchCapabilities.priceRange;
        typedCharacteristicFilters.value = searchCapabilities.typedCharacteristicFilters === true;
    } catch {
        loading = null;
    }
}

function loadOnce(): Promise<void> {
    loading ??= fetchCapabilities();
    return loading;
}

export function useSearchCapabilities(): {
    sortOptions: Readonly<Ref<SortOption[]>>;
    priceRange: Ref<boolean>;
    typedCharacteristicFilters: Ref<boolean>;
    ready: Promise<void>;
} {
    return { sortOptions, priceRange, typedCharacteristicFilters, ready: loadOnce() };
}
