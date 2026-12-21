import { NON_EDITABLE_ORDER_STATES } from '../api/orderDetail';
import { computed, ComputedRef, ref, type Ref } from 'vue';
import { useIsMobileViewport } from '@mivend/ui-kit';
import { confirmControl, type ConfirmControl } from '../utils/confirmControl';
import { useOrderConfirmability } from './useOrderConfirmability';
import { HeaderActions, headerActions } from '../utils/orderHeaderActions';
import type { OrderDetail } from '../api/orderDetail';
import { UseCancelOrderAsStaff, useCancelOrderAsStaff } from './useCancelOrderAsStaff';
import type { useReservationActions } from './useReservationActions';

// The header's confirm and cancel flows live here so a flagged table cell can open them too.
export interface UseOrderHeaderCommands {
    mobile: Ref<boolean>;
    confirmOpen: Ref<boolean>;
    extendOpen: Ref<boolean>;
    cancelOpen: Ref<boolean>;
    cancelFlow: UseCancelOrderAsStaff;
    actions: ComputedRef<HeaderActions>;
    confirm: ComputedRef<ConfirmControl>;
    canCancel: ComputedRef<boolean>;
}

export function useOrderHeaderCommands(deps: {
    order: Ref<OrderDetail | null>;
    reservation: ReturnType<typeof useReservationActions>;
    canSeeChecks: () => boolean;
    canCut: () => boolean;
    cutAllowed: () => boolean;
    onCancelled: () => void;
}): UseOrderHeaderCommands {
    const mobile = useIsMobileViewport(800);
    const confirmOpen = ref(false);
    const extendOpen = ref(false);
    const cancelOpen = ref(false);
    const cancelFlow = useCancelOrderAsStaff(
        () => deps.order.value?.id ?? '',
        () => deps.onCancelled(),
    );
    const cancelOffered = computed(() => !!deps.order.value?.cancellable);
    const answer = useOrderConfirmability(deps.order, () => deps.reservation.canConfirm.value);
    const confirm = computed(() =>
        confirmControl(
            deps.reservation.canConfirm.value,
            deps.reservation.reserved.value,
            answer.value,
            !!deps.order.value &&
                !NON_EDITABLE_ORDER_STATES.includes(deps.order.value.state) &&
                deps.order.value.customFields.reservationState !== 'RESERVED',
        ),
    );
    const actions = computed(() =>
        headerActions(
            {
                canConfirm: deps.reservation.canConfirm.value,
                confirm: confirm.value,
                reserved: deps.reservation.reserved.value,
                canExtend: deps.reservation.canExtend.value,
                termPending: deps.reservation.pending.value,
                canSeeChecks: deps.canSeeChecks(),
                cancelOffered: cancelOffered.value,
                cancelAllowed: cancelFlow.allowed.value,
                canCut: deps.canCut(),
                cutAllowed: deps.cutAllowed(),
            },
            mobile.value,
        ),
    );

    return {
        mobile,
        confirmOpen,
        extendOpen,
        cancelOpen,
        cancelFlow,
        actions,
        confirm,
        canCancel: computed(() => cancelOffered.value && cancelFlow.allowed.value),
    };
}

export type OrderHeaderCommands = ReturnType<typeof useOrderHeaderCommands>;
