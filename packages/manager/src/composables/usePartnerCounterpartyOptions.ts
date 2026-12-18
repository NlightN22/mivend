import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit/src/composables/useLatestRequest';
import type { CounterpartyOption } from '../api/discounts';
import { fetchPartnerCounterparties } from '../api/partners';

const PAGE = 100;
const DELAY_MS = 300;

// The chosen partner's counterparties, searched on the server.
export function usePartnerCounterpartyOptions(selected: () => string[], partnerId: () => string) {
    const picked = ref(new Map<string, CounterpartyOption>());
    const customerSearch = ref('');
    const results = ref<CounterpartyOption[]>([]);

    const { run, cancel } = useLatestRequest(
        async (partner: string, term: string) => {
            try {
                const page = await fetchPartnerCounterparties(partner, PAGE, 0, term || undefined);
                return page.items.map(c => ({ value: c.counterpartyId, label: c.name }));
            } catch (e) {
                console.warn('[partner-counterparties] could not list the counterparties:', e);
                return [];
            }
        },
        items => {
            results.value = items;
        },
    );

    let timer: ReturnType<typeof setTimeout> | undefined;
    function load(delay: number): void {
        clearTimeout(timer);
        cancel();
        const partner = partnerId();
        if (!partner) return;
        const term = customerSearch.value.trim();
        timer = setTimeout(() => void run(partner, term), delay);
    }
    // Immediate: a caller whose partner is fixed from the start would otherwise list nothing until typed.
    watch(
        partnerId,
        () => {
            results.value = [];
            customerSearch.value = '';
            load(0);
        },
        { immediate: true },
    );
    watch(customerSearch, () => load(DELAY_MS));
    onBeforeUnmount(() => clearTimeout(timer));

    const customerOptions = computed(() => {
        const kept = selected().flatMap(id => picked.value.get(id) ?? []);
        const ids = new Set(kept.map(o => o.value));
        return [...kept, ...results.value.filter(o => !ids.has(o.value))];
    });

    function remember(options: CounterpartyOption[]): void {
        for (const option of options) picked.value.set(option.value, option);
    }

    return { customerSearch, customerOptions, remember };
}
