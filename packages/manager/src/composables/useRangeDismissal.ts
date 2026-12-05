import { ref, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import { dismissSalesPlanRangeChange } from '../api/salesPlans';

export interface RangeDismissal {
    sending: Ref<boolean>;
    errorKey: Ref<'failed' | 'notPending' | null>;
    dismiss: (planId: string, changeId: string, comment: string) => Promise<boolean>;
    reset: () => void;
}

export function useRangeDismissal(): RangeDismissal {
    const sending = ref(false);
    const errorKey = ref<'failed' | 'notPending' | null>(null);
    return {
        sending,
        errorKey,
        dismiss: async (planId, changeId, comment) => {
            sending.value = true;
            errorKey.value = null;
            try {
                await dismissSalesPlanRangeChange(planId, changeId, comment);
                return true;
            } catch (e) {
                console.warn('[sales-plans] could not dismiss the range change:', e);
                errorKey.value =
                    e instanceof AdminApiError && e.code === 'RANGE_CHANGE_NOT_PENDING'
                        ? 'notPending'
                        : 'failed';
                return false;
            } finally {
                sending.value = false;
            }
        },
        reset: () => {
            errorKey.value = null;
        },
    };
}
