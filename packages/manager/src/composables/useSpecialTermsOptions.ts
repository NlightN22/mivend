import { computed, onMounted, ref } from 'vue';
import {
    fetchFacets,
    fetchPriceTypeCodes,
    searchDiscountCounterparties,
    type CounterpartyOption,
    type FacetOption,
} from '../api/discounts';
import { useDebouncedSearch } from './useDebouncedSearch';

// Lists the special terms form picks from; picked counterparties stay listed while the search changes.
export function useSpecialTermsOptions(selected: () => string[]) {
    const priceTypes = ref<string[]>([]);
    const facets = ref<FacetOption[]>([]);
    const picked = ref(new Map<string, CounterpartyOption>());
    const { term: customerSearch, results } = useDebouncedSearch(searchDiscountCounterparties, []);

    const customerOptions = computed(() => {
        const kept = selected().flatMap(id => picked.value.get(id) ?? []);
        const ids = new Set(kept.map(o => o.value));
        return [...kept, ...results.value.filter(o => !ids.has(o.value))];
    });

    function remember(options: CounterpartyOption[]): void {
        for (const option of options) picked.value.set(option.value, option);
    }

    onMounted(async () => {
        [priceTypes.value, facets.value] = await Promise.all([
            fetchPriceTypeCodes(),
            fetchFacets(),
        ]);
    });

    return { priceTypes, facets, customerSearch, customerOptions, remember };
}
