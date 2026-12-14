import { onMounted, ref } from 'vue';
import { fetchFacets, fetchPriceTypeCodes, type FacetOption } from '../api/discounts';
import { usePartnerCounterpartyOptions } from './usePartnerCounterpartyOptions';

// Lists the special terms form picks from.
export function useSpecialTermsOptions(selected: () => string[], partnerId: () => string) {
    const priceTypes = ref<string[]>([]);
    const facets = ref<FacetOption[]>([]);
    const counterparties = usePartnerCounterpartyOptions(selected, partnerId);

    onMounted(async () => {
        [priceTypes.value, facets.value] = await Promise.all([
            fetchPriceTypeCodes(),
            fetchFacets(),
        ]);
    });

    return { priceTypes, facets, ...counterparties };
}
