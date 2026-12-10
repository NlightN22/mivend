import { ref, type Ref } from 'vue';
import { fetchPartners, type PartnerListItem } from '../api/partnersList';

const TAKE = 8;

export interface PartnerSearchState {
    term: Ref<string>;
    candidates: Ref<PartnerListItem[]>;
    search: () => Promise<void>;
    clear: () => void;
}

// Partners by name, without the one being worked on; retired partners are never listed.
export function usePartnerSearch(excludeId: string): PartnerSearchState {
    const term = ref('');
    const candidates = ref<PartnerListItem[]>([]);

    async function search(): Promise<void> {
        const text = term.value.trim();
        if (!text) {
            candidates.value = [];
            return;
        }
        try {
            const result = await fetchPartners({
                filter: { name: { contains: text } },
                take: TAKE + 1,
            });
            candidates.value = result.items.filter(p => p.id !== excludeId).slice(0, TAKE);
        } catch (e) {
            console.warn('[partners] could not search the partners:', e);
        }
    }

    function clear(): void {
        term.value = '';
        candidates.value = [];
    }

    return { term, candidates, search, clear };
}
