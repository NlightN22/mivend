import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { AdminApiError } from '../api/client';
import {
    fetchSalesPlanCancellation,
    requestSalesPlanCancellation,
    type SalesPlanCancellationState,
} from '../api/salesPlanCancellation';

export interface SalesPlanCancellationForm {
    state: Ref<SalesPlanCancellationState | null>;
    loadFailed: Ref<boolean>;
    sending: Ref<boolean>;
    sendFailed: Ref<boolean>;
    sendErrorCode: Ref<string | null>;
    request: (reason: string) => Promise<boolean>;
    reload: () => void;
}

export function useSalesPlanCancellation(
    planId: () => string,
    effective: () => string | null,
): SalesPlanCancellationForm {
    const state: Ref<SalesPlanCancellationState | null> = ref(null);
    const loadFailed = ref(false);
    const sending = ref(false);
    const sendFailed = ref(false);
    const sendErrorCode = ref<string | null>(null);

    const { run } = useLatestRequest(
        async () => {
            try {
                return { state: await fetchSalesPlanCancellation(planId()) };
            } catch (e) {
                console.warn('[sales-plans] could not load the cancellation:', e);
                return null;
            }
        },
        result => {
            loadFailed.value = result === null;
            state.value = result?.state ?? null;
        },
    );
    watch([planId, effective], () => void run(), { immediate: true });

    // True when the request was accepted; the caller then reloads the card.
    async function request(reason: string): Promise<boolean> {
        sending.value = true;
        sendFailed.value = false;
        sendErrorCode.value = null;
        try {
            await requestSalesPlanCancellation(planId(), reason);
            await run();
            return true;
        } catch (e) {
            console.warn('[sales-plans] the cancellation was not sent:', e);
            sendFailed.value = true;
            sendErrorCode.value = e instanceof AdminApiError ? (e.code ?? null) : null;
            return false;
        } finally {
            sending.value = false;
        }
    }

    return {
        state,
        loadFailed,
        sending,
        sendFailed,
        sendErrorCode,
        request,
        reload: () => void run(),
    };
}
