import { onMounted, ref, type Ref } from 'vue';
import { fetchTerritories } from '../api/territoriesList';

// Product territories are few; the filter picker offers them all.
const PICKER_TAKE = 200;
const PRODUCT_TERRITORIES = { type: { eq: 'product' } };

export function useProductTerritoryOptions(): Ref<Array<{ value: string; label: string }>> {
    const options = ref<Array<{ value: string; label: string }>>([]);
    onMounted(async () => {
        try {
            const { items } = await fetchTerritories({
                filter: PRODUCT_TERRITORIES,
                take: PICKER_TAKE,
            });
            options.value = items.map(i => ({ value: i.id, label: i.name }));
        } catch (e) {
            console.warn('[territories] could not load the product territories:', e);
        }
    });
    return options;
}
