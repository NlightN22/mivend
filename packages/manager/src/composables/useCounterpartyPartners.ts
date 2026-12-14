import { shallowRef, watch, type ShallowRef } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchCounterpartyParties,
    type CounterpartyKey,
    type PartnerRef,
} from '../api/counterpartyParties';

// The partners of the counterparties on screen, one request per page; a failure leaves plain text.
export function useCounterpartyPartners(
    keys: () => string[],
    by: CounterpartyKey = 'ids',
): ShallowRef<Map<string, PartnerRef>> {
    const partners = shallowRef(new Map<string, PartnerRef>());
    const { run } = useLatestRequest(
        async (wanted: string[]) => {
            try {
                return await fetchCounterpartyParties(wanted, by);
            } catch (e) {
                console.warn('[partners] could not resolve the partners:', e);
                return null;
            }
        },
        found => {
            partners.value = new Map(
                [...(found ?? [])].flatMap(([key, party]) =>
                    party.partner ? [[key, party.partner] as const] : [],
                ),
            );
        },
    );
    watch(
        () => [...new Set(keys().filter(Boolean))].sort().join(','),
        joined => void run(joined ? joined.split(',') : []),
        { immediate: true },
    );
    return partners;
}
