import { ref, type Ref } from 'vue';
import { adminApi } from '../api/client';
import {
    CreditWarningPercentDocument,
    SetCreditWarningPercentDocument,
} from '../api/generated/graphql';

export const DEFAULT_CREDIT_WARNING_PERCENT = 80;

export function useCreditWarningPercent(): {
    percent: Ref<number>;
    save: (value: number) => Promise<void>;
} {
    const percent = ref(DEFAULT_CREDIT_WARNING_PERCENT);
    void adminApi(CreditWarningPercentDocument)
        .then(result => (percent.value = result.creditWarningPercent))
        .catch((e: unknown) => console.error('[useCreditWarningPercent]', e));
    async function save(value: number): Promise<void> {
        const result = await adminApi(SetCreditWarningPercentDocument, { percent: value });
        percent.value = result.setCreditWarningPercent;
    }
    return { percent, save };
}
