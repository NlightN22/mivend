import { ref, watch } from 'vue';

import { fetchCustomerCardFacts, type CustomerCardFacts } from '../api/customerCardFacts';

// Secondary card data: a failure leaves the card without the links and the term, never broken.
export function useCustomerCardFacts(counterpartyId: () => string) {
    const facts = ref<CustomerCardFacts | null>(null);
    let latest = 0;

    watch(
        counterpartyId,
        async id => {
            const request = ++latest;
            facts.value = null;
            if (!id) return;
            const loaded = await fetchCustomerCardFacts(id).catch(() => null);
            if (request === latest) facts.value = loaded;
        },
        { immediate: true },
    );

    return { facts };
}
