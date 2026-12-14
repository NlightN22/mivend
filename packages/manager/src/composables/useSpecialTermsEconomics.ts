import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit/src/composables/useLatestRequest';
import type { SpecialTermsEconomicsInput } from '../api/generated/graphql';

export interface EconomicsSubject {
    counterpartyIds: string[];
    percent: string | number | null;
    validFrom: string | null;
    validTo: string | null;
    facetCode: string | null;
    facetValueCode: string | null;
    contractCommitmentId?: string | null;
}

const DELAY_MS = 500;
const UNAVAILABLE = 'unavailable' as const;

// Read only: a failed or slow figure never blocks the form, and is never shown as zero.
export function useSpecialTermsEconomics<T>(
    subject: () => EconomicsSubject,
    fetch: (input: SpecialTermsEconomicsInput) => Promise<T>,
) {
    const answer = shallowRef<T | typeof UNAVAILABLE | null>(null);

    const input = computed(() => {
        const s = subject();
        const percent = Number(s.percent);
        // Negative is a markup.
        const size = Math.abs(percent);
        const valid = Number.isInteger(size) && size > 0 && size <= 100;
        const { validFrom, validTo, counterpartyIds } = s;
        if (!valid || !validFrom || !validTo || validTo < validFrom) return null;
        if (!counterpartyIds.length) return null;
        return {
            counterpartyIds,
            percent,
            validFrom: new Date(validFrom).toISOString(),
            validTo: new Date(validTo).toISOString(),
            facetCode: s.facetCode || null,
            facetValueCode: s.facetValueCode || null,
        };
    });

    const request = useLatestRequest(
        async (value: NonNullable<typeof input.value>) => {
            try {
                return await fetch(value);
            } catch (e) {
                console.warn('[special-terms] economics are unavailable:', e);
                return UNAVAILABLE;
            }
        },
        result => {
            answer.value = result;
        },
    );

    let timer: ReturnType<typeof setTimeout> | undefined;
    let waiting = 0;
    watch(
        () => JSON.stringify(input.value),
        () => {
            clearTimeout(timer);
            request.cancel();
            answer.value = null;
            if (input.value) {
                timer = setTimeout(() => void request.run(input.value!), waiting);
            }
            waiting = DELAY_MS;
        },
        { immediate: true },
    );
    onBeforeUnmount(() => clearTimeout(timer));

    return { answer, ready: computed(() => input.value !== null) };
}
