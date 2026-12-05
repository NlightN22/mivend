import { ref, type Ref } from 'vue';
import { shopApi } from '../api/client';
import { CreditWarningPercentDocument } from '../api/generated/graphql';
import { DEFAULT_CREDIT_WARNING_PERCENT } from '../utils/creditLimit';

export function useCreditWarningPercent(): Ref<number> {
    const percent = ref(DEFAULT_CREDIT_WARNING_PERCENT);
    void shopApi(CreditWarningPercentDocument)
        .then(result => (percent.value = result.creditWarningPercent))
        .catch((e: unknown) => console.error('[useCreditWarningPercent]', e));
    return percent;
}
