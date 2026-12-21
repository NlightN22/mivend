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
    cancelOffered: boolean;
    cancelAllowed: boolean;
    canCut: boolean;
    cutAllowed: boolean;
}

export interface HeaderActions {
    confirm: boolean;
    cancel: boolean;
    cancelDisabled: boolean;
    menu: ActionMenuItem[];
    notes: string[];
}

// Release and extend only after a reservation exists; an open term request blocks a new extension.
// A missing right leaves the action visible but inactive and adds its reason to the notes.
export function headerActions(i: HeaderActionInputs, mobile: boolean): HeaderActions {
    const confirm = i.confirm.offered;
    const cancel = i.cancelOffered;
    const menu: ActionMenuItem[] = [];
    const notes: string[] = [];
    if (cancel && !i.cancelAllowed) notes.push(tr('orderDetail.rights.cancel'));
    if (i.reserved && !(i.canConfirm && i.canExtend))
        notes.push(tr('orderDetail.rights.reservation'));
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
    if (i.canCut) {
        menu.push({
            key: 'cut',
            label: tr('orderDetail.actions.cutLines'),
            disabled: !i.cutAllowed,
        });
        if (!i.cutAllowed) notes.push(tr('orderDetail.rights.lines'));
    }
    menu.push({ key: 'proformas', label: tr('orderDetail.actions.proformas') });
    menu.push({ key: 'documents', label: tr('orderDetail.actions.documents') });
    if (i.reserved)
        menu.push({
            key: 'release',
            label: tr('orderDetail.actions.releaseReservation'),
            disabled: !i.canConfirm,
        });
    if (i.reserved && !i.termPending)
        menu.push({
            key: 'extend',
            label: tr('orderDetail.actions.extendReservation'),
            disabled: !i.canExtend,
        });
    if (mobile && cancel)
        menu.push({
            key: 'cancel',
            label: tr('orderDetail.actions.cancelOrder'),
            danger: true,
            disabled: !i.cancelAllowed,
        });
    return {
        confirm: confirm && !mobile,
        cancel: cancel && !mobile,
        cancelDisabled: !i.cancelAllowed,
        menu,
        notes,
    };
}
