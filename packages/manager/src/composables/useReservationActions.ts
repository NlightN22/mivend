import { tr } from '../utils/lazyLabels';
import { computed, onMounted, reactive, ref, watch, type ComputedRef, type Ref } from 'vue';
import {
    confirmOrder,
    extendOrderReservation,
    fetchReservationCeiling,
    fetchReservationExtensionLimit,
    releaseOrderReservation,
    type OrderReservation,
    type ReservationCeiling,
} from '../api/reservation';
import { AdminApiError } from '../api/client';
import { useAuthStore } from '../stores/auth';

function approvalBlockMessage(e: unknown): string | null {
    if (!(e instanceof AdminApiError)) return null;
    if (e.code === 'APPROVAL_PENDING') return tr('orderDetail.reservation.approvalPending');
    if (e.code === 'APPROVAL_NOT_PASSED') return tr('orderDetail.reservation.approvalNotPassed');
    if (e.code === 'RESERVATION_CEILING_EXCEEDED') {
        return tr('orderDetail.reservation.ceilingExceeded');
    }
    return null;
}

export interface UseReservationActions {
    form: { days: string; extendDays: string };
    submitting: Ref<boolean>;
    error: Ref<string>;
    extensionMaxDays: Ref<number | null>;
    ceiling: Ref<ReservationCeiling | null>;
    reserved: ComputedRef<boolean>;
    expiresAt: ComputedRef<OrderReservation['expiresAt'] | null>;
    canExtend: ComputedRef<boolean>;
    canConfirm: ComputedRef<boolean>;
    confirm: () => Promise<boolean>;
    extend: () => Promise<boolean>;
    release: () => Promise<boolean>;
}

export function useReservationActions(options: {
    orderId: () => string;
    reservations: Ref<OrderReservation[]>;
    defaultDays: () => number;
    onChanged: () => void;
}): UseReservationActions {
    const authStore = useAuthStore();
    const form = reactive({ days: String(options.defaultDays()), extendDays: '1' });
    const submitting = ref(false);
    const error = ref('');
    const extensionMaxDays = ref<number | null>(null);
    const ceiling = ref<ReservationCeiling | null>(null);

    watch(options.defaultDays, days => {
        form.days = String(days);
    });

    const active = computed(() => options.reservations.value.filter(r => r.status === 'active'));
    const reserved = computed(() => active.value.length > 0);
    // All lines share one expiresAt (see ReservationService.confirmOrder), so any active row works.
    const expiresAt = computed(() => active.value[0]?.expiresAt ?? null);
    // A role with no configured limit gets no extend action (absence is strict, see fetchReservationExtensionLimit).
    const canExtend = computed(() => extensionMaxDays.value !== null);
    const canConfirm = computed(() => authStore.hasPermission('ConfirmOrder'));

    // The order id is empty until the order has loaded, so the ceiling is read when it arrives.
    watch(
        options.orderId,
        async id => {
            ceiling.value = id ? await fetchReservationCeiling(id).catch(() => null) : null;
        },
        { immediate: true },
    );

    onMounted(async () => {
        const roleCode = authStore.roleCode;
        if (!roleCode) return;
        const limit = await fetchReservationExtensionLimit(roleCode);
        extensionMaxDays.value = limit?.maxExtraDays ?? null;
    });

    async function run(action: () => Promise<unknown>, failure: string): Promise<boolean> {
        submitting.value = true;
        error.value = '';
        try {
            await action();
            options.onChanged();
            return true;
        } catch (e) {
            error.value = approvalBlockMessage(e) ?? (e instanceof Error ? e.message : failure);
            return false;
        } finally {
            submitting.value = false;
        }
    }

    function positiveDays(value: string, message: string): number | null {
        const days = Number(value);
        if (Number.isInteger(days) && days > 0) return days;
        error.value = message;
        return null;
    }

    async function confirm(): Promise<boolean> {
        const days = positiveDays(form.days, tr('orderDetail.reservation.daysInvalid'));
        if (days === null) return false;
        return run(
            () => confirmOrder(options.orderId(), days),
            tr('orderDetail.reservation.confirmFailed'),
        );
    }

    async function extend(): Promise<boolean> {
        const days = positiveDays(form.extendDays, tr('orderDetail.reservation.extendInvalid'));
        if (days === null) return false;
        return run(
            () => extendOrderReservation(options.orderId(), days),
            tr('orderDetail.reservation.extendFailed'),
        );
    }

    const release = (): Promise<boolean> =>
        run(
            () => releaseOrderReservation(options.orderId()),
            tr('orderDetail.reservation.releaseFailed'),
        );

    return {
        form,
        submitting,
        error,
        extensionMaxDays,
        ceiling,
        reserved,
        expiresAt,
        canExtend,
        canConfirm,
        confirm,
        extend,
        release,
    };
}
