import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { shopApi } from '../api/client';
import { CartBenefitsDocument, type CartBenefitsQuery } from '../api/generated/graphql';

type Benefits = CartBenefitsQuery['cartBenefits'];
export type NextBenefit = Benefits['next'][number];

export const useCartBenefitsStore = defineStore('cartBenefits', () => {
    const benefits = ref<Benefits>({ applied: [], next: [] });
    const applied = computed(() => benefits.value.applied);
    const next = computed(() => benefits.value.next);
    const nextByLine = computed(
        () => new Map(benefits.value.next.map(step => [step.orderLineId, step])),
    );

    // A failed read shows nothing rather than an offer that may no longer hold.
    const { run: refresh } = useLatestRequest(
        async () => {
            try {
                return (await shopApi(CartBenefitsDocument)).cartBenefits;
            } catch (e) {
                console.error('[cartBenefits]', e);
                return { applied: [], next: [] };
            }
        },
        result => {
            benefits.value = result;
        },
    );

    return { applied, next, nextByLine, refresh };
});
