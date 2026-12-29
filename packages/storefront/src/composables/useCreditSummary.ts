import { onMounted, ref, type Ref } from 'vue';
import { shopApi } from '../api/client';
import { MyCreditSummaryDocument, type MyCreditSummaryQuery } from '../api/generated/graphql';

export type CreditSummary = NonNullable<MyCreditSummaryQuery['myCreditSummary']>;

// The figures the order check uses (partner sum when the counterparty has a partner), not limit minus balance.
export function useCreditSummary(): Ref<CreditSummary | null> {
    const summary = ref<CreditSummary | null>(null);
    onMounted(() => {
        void shopApi(MyCreditSummaryDocument)
            .then(result => (summary.value = result.myCreditSummary ?? null))
            .catch((e: unknown) => console.error('[useCreditSummary]', e));
    });
    return summary;
}
