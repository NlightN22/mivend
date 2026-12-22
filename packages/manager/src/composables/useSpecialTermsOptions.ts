import { onMounted, ref, watch } from 'vue';
import {
    fetchContractPriceType,
    fetchFacets,
    fetchPriceTypeCodes,
    fetchPriceTypeNames,
    type FacetOption,
    type PriceTypeName,
} from '../api/discounts';
import { usePartnerCounterpartyOptions } from './usePartnerCounterpartyOptions';

// Lists the special terms form picks from.
export function useSpecialTermsOptions(selected: () => string[], partnerId: () => string) {
    const priceTypes = ref<string[]>([]);
    const facets = ref<FacetOption[]>([]);
    const counterparties = usePartnerCounterpartyOptions(selected, partnerId);

    const priceTypeNames = ref(new Map<string, string>());
    const contractPriceType = ref<PriceTypeName | null>(null);

    onMounted(async () => {
        [priceTypes.value, facets.value] = await Promise.all([
            fetchPriceTypeCodes(),
            fetchFacets(),
        ]);
        try {
            priceTypeNames.value = new Map(
                (await fetchPriceTypeNames()).map(p => [p.code, p.name]),
            );
        } catch (e) {
            console.warn('[special-terms] price type names are not available:', e);
        }
    });

    // The first named customer's contract decides the default; the server checks all of them.
    watch(
        () => selected()[0] ?? '',
        async id => {
            contractPriceType.value = null;
            if (!id) return;
            try {
                const found = await fetchContractPriceType(id);
                if (selected()[0] === id) contractPriceType.value = found;
            } catch (e) {
                console.warn('[special-terms] could not read the contract price type:', e);
            }
        },
        { immediate: true },
    );

    return { priceTypes, priceTypeNames, contractPriceType, facets, ...counterparties };
}
