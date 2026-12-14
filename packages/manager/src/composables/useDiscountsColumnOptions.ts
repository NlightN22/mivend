import { onMounted, ref } from 'vue';
import { fetchFacets, fetchPriceTypeCodes } from '../api/discounts';

interface Option {
    value: string;
    label: string;
}

// The price type and product group lists the discounts table filters offer; a failed list stays empty.
export function useDiscountsColumnOptions() {
    const priceTypeOptions = ref<Option[]>([]);
    const groupOptions = ref<Option[]>([]);
    onMounted(async () => {
        const [codes, facets] = await Promise.allSettled([fetchPriceTypeCodes(), fetchFacets()]);
        if (codes.status === 'fulfilled') {
            priceTypeOptions.value = codes.value.map(code => ({ value: code, label: code }));
        }
        if (facets.status === 'fulfilled') {
            const byCode = new Map<string, string>();
            for (const v of facets.value.flatMap(f => f.values)) byCode.set(v.code, v.name);
            groupOptions.value = [...byCode]
                .map(([value, label]) => ({ value, label }))
                .sort((x, y) => x.label.localeCompare(y.label));
        }
    });
    return { priceTypeOptions, groupOptions };
}
