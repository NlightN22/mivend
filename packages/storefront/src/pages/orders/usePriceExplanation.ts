import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import { PriceExplanationDocument, type PriceExplanationQuery } from '../../api/generated/graphql';

export type LinePriceExplanation = NonNullable<PriceExplanationQuery['priceExplanation']>;

export function usePriceExplanation(orderLineId: () => string): {
    explanation: Ref<LinePriceExplanation | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
} {
    const explanation = ref<LinePriceExplanation | null>(null);
    const loading = ref(false);
    const failed = ref(false);
    let loaded = false;

    async function load(): Promise<void> {
        if (loaded) return;
        loading.value = true;
        failed.value = false;
        try {
            const result = await shopApi(PriceExplanationDocument, {
                orderLineId: orderLineId(),
            });
            explanation.value = result.priceExplanation ?? null;
            loaded = true;
        } catch (e) {
            console.error('[usePriceExplanation]', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    return { explanation, loading, failed, load };
}
