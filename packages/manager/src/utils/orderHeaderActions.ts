import { tr } from './lazyLabels';
import type { ActionMenuItem } from '@mivend/ui-kit';
import type { ConfirmControl } from './confirmControl';

export interface HeaderActionInputs {
    canConfirm: boolean;
    confirm: ConfirmControl;
    reserved: boolean;
    canExtend: boolean;
    termPending: boolean;
    canSeeChecks: boolean;
    cancelVisible: boolean;
    canCut: boolean;
}

export interface HeaderActions {
    confirm: boolean;
    cancel: boolean;
    menu: ActionMenuItem[];
}

// Release and extend only after a reservation exists; an open term request blocks a new extension.
export function headerActions(i: HeaderActionInputs, mobile: boolean): HeaderActions {
    const confirm = i.confirm.offered;
    const cancel = i.cancelVisible;
    const menu: ActionMenuItem[] = [];
    if (mobile && confirm)
        menu.push({
            key: 'confirm',
            label: tr('orderDetail.actions.confirmOrder'),
            disabled: !i.confirm.allowed,
        });
    if (i.canSeeChecks)
        menu.push({
            key: 'recompute',
            label: tr('orderDetail.actions.recomputeChecks'),
            disabled: !i.canConfirm,
        });
    if (i.canCut) menu.push({ key: 'cut', label: tr('orderDetail.actions.cutLines') });
    menu.push({ key: 'proformas', label: tr('orderDetail.actions.proformas') });
    menu.push({ key: 'documents', label: tr('orderDetail.actions.documents') });
    if (i.reserved && i.canConfirm)
        menu.push({ key: 'release', label: tr('orderDetail.actions.releaseReservation') });
    if (i.reserved && i.canExtend && !i.termPending)
        menu.push({ key: 'extend', label: tr('orderDetail.actions.extendReservation') });
    if (mobile && cancel)
        menu.push({ key: 'cancel', label: tr('orderDetail.actions.cancelOrder'), danger: true });
    return { confirm: confirm && !mobile, cancel: cancel && !mobile, menu };
}
