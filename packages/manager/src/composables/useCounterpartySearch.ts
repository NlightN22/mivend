import { ref, type Ref } from 'vue';
import { fetchCustomersPage, type CustomerListItem } from '../api/customers';

export interface CounterpartySearchState {
    term: Ref<string>;
    candidates: Ref<CustomerListItem[]>;
    search: () => Promise<void>;
    clear: () => void;
}

// Active counterparties by name or tax id; the term is the only state the picker owns.
export function useCounterpartySearch(): CounterpartySearchState {
    const term = ref('');
    const candidates = ref<CustomerListItem[]>([]);

    async function search(): Promise<void> {
        const text = term.value.trim();
        if (!text) {
            candidates.value = [];
            return;
        }
        try {
            candidates.value = (
                await fetchCustomersPage({ search: text, status: 'active', take: 10 })
            ).items;
        } catch (e) {
            console.warn('[partners] could not search the counterparties:', e);
        }
    }

    function clear(): void {
        term.value = '';
        candidates.value = [];
    }

    return { term, candidates, search, clear };
}
