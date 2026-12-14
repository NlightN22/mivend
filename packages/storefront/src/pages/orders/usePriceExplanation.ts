import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import {
    PriceExplanationDocument,
    PriceExplanationForVariantDocument,
    type PriceExplanationQuery,
} from '../../api/generated/graphql';

export type LinePriceExplanation = NonNullable<PriceExplanationQuery['priceExplanation']>;

export type ExplanationTarget = { orderLineId: string } | { variantId: string };

export function usePriceExplanation(target: () => ExplanationTarget): {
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
            const t = target();
            explanation.value =
                'variantId' in t
                    ? ((
                          await shopApi(PriceExplanationForVariantDocument, {
                              variantId: t.variantId,
                          })
                      ).priceExplanationForVariant ?? null)
                    : ((await shopApi(PriceExplanationDocument, { orderLineId: t.orderLineId }))
                          .priceExplanation ?? null);
            // A cart price follows the quantity, so a variant is read again at each open.
            loaded = !('variantId' in t);
        } catch (e) {
            console.error('[usePriceExplanation]', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    return { explanation, loading, failed, load };
}
