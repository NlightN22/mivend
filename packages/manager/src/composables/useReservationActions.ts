import { computed, reactive, ref, watch, type ComputedRef, type Ref } from 'vue';
import {
    confirmOrder,
    extendOrderReservation,
    fetchReservationTermRequests,
    releaseOrderReservation,
    resendReservationTermRequest,
    type OrderReservation,
    type ReservationTermRequest,
} from '../api/reservation';
import { useAuthStore } from '../stores/auth';
import { reservationErrorMessage } from '../utils/reservationTerm';
import { tr } from '../utils/lazyLabels';

export interface UseReservationActions {
    form: { days: string; reason: string; endDate: string; extendReason: string };
    submitting: Ref<boolean>;
    error: Ref<string>;
    requests: Ref<ReservationTermRequest[]>;
    pending: ComputedRef<boolean>;
    reserved: ComputedRef<boolean>;
    expiresAt: ComputedRef<string | null>;
    canExtend: ComputedRef<boolean>;
    canConfirm: ComputedRef<boolean>;
    confirm: () => Promise<boolean>;
    extend: () => Promise<boolean>;
    resend: (requestId: string) => Promise<boolean>;
    release: () => Promise<boolean>;
    loadRequests: () => Promise<void>;
}

export function useReservationActions(options: {
    orderId: () => string;
    reservations: Ref<OrderReservation[]>;
    defaultDays: () => number;
    onChanged: () => void;
}): UseReservationActions {
    const authStore = useAuthStore();
    const form = reactive({
        days: String(options.defaultDays()),
        reason: '',
        endDate: '',
        extendReason: '',
    });
    const submitting = ref(false);
    const error = ref('');
    const requests = ref<ReservationTermRequest[]>([]);

    watch(options.defaultDays, days => {
        form.days = String(days);
    });

    const active = computed(() => options.reservations.value.filter(r => r.status === 'active'));
    const reserved = computed(() => active.value.length > 0);
    // The latest end of the active rows, the one an extension counts from.
    const expiresAt = computed(() => {
        const ends = active.value.map(r => r.expiresAt as string).sort();
        return ends[ends.length - 1] ?? null;
    });
    const pending = computed(() => requests.value.some(r => r.status === 'submitted'));
    const canExtend = computed(() => authStore.hasPermission('UpdateOrder'));
    const canConfirm = computed(() => authStore.hasPermission('ConfirmOrder'));

    async function loadRequests(): Promise<void> {
        const id = options.orderId();
        requests.value = id ? await fetchReservationTermRequests(id).catch(() => []) : [];
    }
    // The order id is empty until the order has loaded.
    watch(options.orderId, () => void loadRequests(), { immediate: true });

    async function run(action: () => Promise<unknown>, failure: string): Promise<boolean> {
        submitting.value = true;
        error.value = '';
        try {
            await action();
            await loadRequests();
            options.onChanged();
            return true;
        } catch (e) {
            error.value = reservationErrorMessage(e, failure);
            return false;
        } finally {
            submitting.value = false;
        }
    }

    async function confirm(): Promise<boolean> {
        const days = Number(form.days);
        if (!Number.isInteger(days) || days <= 0) {
            error.value = tr('orderDetail.reservation.daysInvalid');
            return false;
        }
        return run(
            () => confirmOrder(options.orderId(), days, form.reason.trim()),
            tr('orderDetail.reservation.confirmFailed'),
        );
    }

    async function extend(): Promise<boolean> {
        const reason = form.extendReason.trim();
        if (!form.endDate || !reason) {
            error.value = tr('reservationTerm.extend.incomplete');
            return false;
        }
        return run(
            () => extendOrderReservation(options.orderId(), form.endDate, reason),
            tr('orderDetail.reservation.extendFailed'),
        );
    }

    const resend = (requestId: string): Promise<boolean> =>
        run(() => resendReservationTermRequest(requestId), tr('reservationTerm.card.resendFailed'));

    const release = (): Promise<boolean> =>
        run(
            () => releaseOrderReservation(options.orderId()),
            tr('orderDetail.reservation.releaseFailed'),
        );

    return {
        form,
        submitting,
        error,
        requests,
        pending,
        reserved,
        expiresAt,
        canExtend,
        canConfirm,
        confirm,
        extend,
        resend,
        release,
        loadRequests,
    };
}
