import { te, tr } from '../utils/lazyLabels';
import { computed, ComputedRef, Ref, ref } from 'vue';
import { startActingSession } from '../api/actingSession';
import { AdminApiError } from '../api/client';
import { useAuthStore } from '../stores/auth';

const NOT_READY = /^ORDER_NOT_READY:\s*(.+)$/;

export function actingErrorText(e: unknown): string {
    if (e instanceof AdminApiError && e.code === 'ACTING_COUNTERPARTY_INACTIVE') {
        return tr('orderDetail.actInactive');
    }
    if (!(e instanceof Error)) return tr('orderDetail.actAsFailed');
    const codes = NOT_READY.exec(e.message)?.[1]
        .split(',')
        .map(c => c.trim());
    if (!codes) return e.message;
    return codes
        .map(c => (te(`orderReadiness.codes.${c}`) ? tr(`orderReadiness.codes.${c}`) : c))
        .join(' ');
}

export interface UseActAsCustomer {
    allowed: ComputedRef<boolean>;
    starting: Ref<boolean>;
    error: Ref<string>;
    start: () => Promise<void>;
}

export function useActAsCustomer(
    counterpartyId: () => string,
    tradingPointId: () => string | null = () => null,
): UseActAsCustomer {
    const auth = useAuthStore();
    const allowed = computed(() => auth.hasPermission('CreateOrder'));
    const starting = ref(false);
    const error = ref('');

    async function start(): Promise<void> {
        // Opened before the request so the browser treats it as a click-initiated tab.
        const tab = window.open('about:blank', '_blank');
        if (tab) tab.opener = null;
        starting.value = true;
        error.value = '';
        try {
            const url = await startActingSession(counterpartyId(), tradingPointId());
            if (tab) tab.location.href = url;
            else window.open(url, '_blank');
        } catch (e) {
            tab?.close();
            error.value = actingErrorText(e);
        } finally {
            starting.value = false;
        }
    }

    return { allowed, starting, error, start };
}
