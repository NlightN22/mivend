import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSalesPlanDismissedChanges,
    fetchSalesPlanTransferChanges,
    type SalesPlanDismissedChange,
    type SalesPlanTransferChange,
} from '../api/salesPlanChanges';

export interface SalesPlanChangeAnswersState {
    transfers: Ref<SalesPlanTransferChange[]>;
    dismissed: Ref<SalesPlanDismissedChange[]>;
    failed: Ref<boolean>;
    reload: () => void;
}

// Pending transfers and the changes already answered; `revision` changes whenever the plan card was read again.
export function useSalesPlanChangeAnswers(
    planId: () => string,
    revision: () => unknown,
): SalesPlanChangeAnswersState {
    const transfers = ref<SalesPlanTransferChange[]>([]);
    const dismissed = ref<SalesPlanDismissedChange[]>([]);
    const failed = ref(false);
    const { run } = useLatestRequest(
        async () => {
            const plan = planId();
            try {
                const [pending, answered] = await Promise.all([
                    fetchSalesPlanTransferChanges(plan),
                    fetchSalesPlanDismissedChanges(plan),
                ]);
                return { pending, answered, broken: false };
            } catch (e) {
                console.warn('[sales-plans] could not load the transfers and dismissals:', e);
                return { pending: [], answered: [], broken: true };
            }
        },
        result => {
            transfers.value = result?.pending ?? [];
            dismissed.value = result?.answered ?? [];
            failed.value = result?.broken ?? true;
        },
    );
    const reload = (): void => void run();
    watch([planId, revision], reload, { immediate: true });
    return { transfers, dismissed, failed, reload };
}
