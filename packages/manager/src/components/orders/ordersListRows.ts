import { formatDate, formatMoney } from '../../i18n/format';
import { tr } from '../../utils/lazyLabels';
import type { StatusBadgeVariant } from '@mivend/ui-kit';
import {
    ORDER_RESERVATION_STATE_BADGE_VARIANT,
    ORDER_RESERVATION_STATE_OPTIONS,
    ORDER_STATE_BADGE_VARIANT,
    ORDER_STATE_LABEL,
    type BranchOption,
    type ManagerOption,
    type OrderListItem,
} from '../../api/orders';
import { toPartnerRef, type PartnerRef } from '../../api/counterpartyParties';

export interface OrderFlag {
    label: string;
    variant: StatusBadgeVariant;
}

export type OrderListRow = {
    id: string;
    code: string;
    createdAt: string;
    customer: string;
    partner: PartnerRef | null;
    inn: string;
    priceTypeCode: string;
    manager: string;
    branch: string;
    state: string;
    stateVariant: StatusBadgeVariant;
    flags: OrderFlag[];
    total: string;
    currencyCode: string;
    placedBy: string;
    placedByMeta: string;
    reservation: string;
    reservationVariant: StatusBadgeVariant;
    reservationUntil: string;
    attention: string;
};

export interface OrderRowContext {
    managers: ManagerOption[];
    branches: BranchOption[];
    isRejected: (erpStatus: string | null | undefined) => boolean;
    reservationEnds?: Map<string, string>;
}

function lookup<T extends { id: string }>(
    list: T[],
    id: string | null | undefined,
    pick: (item: T) => string,
): string {
    if (!id) return '—';
    const found = list.find(item => item.id === id);
    return found ? pick(found) : '—';
}

// A null placedByAdministratorId means the customer placed the order on the storefront.
export function placedByLabel(order: OrderListItem, managers: ManagerOption[]): string {
    if (order.customFields?.isExternal) return tr('orders.list.placedByErp');
    const adminId = order.customFields?.placedByAdministratorId;
    if (adminId) return lookup(managers, adminId, m => m.name);
    return order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : '—';
}

function flagsFor(order: OrderListItem, ctx: OrderRowContext): OrderFlag[] {
    const flags: OrderFlag[] = [];
    if (order.creditLimitExceeded)
        flags.push({ label: tr('orders.flags.creditLimitExceeded'), variant: 'warning' });
    if (order.creditOverdue)
        flags.push({ label: tr('orders.flags.creditOverdue'), variant: 'warning' });
    if (ctx.isRejected(order.customFields?.erpStatus))
        flags.push({ label: tr('orders.flags.rejectedByErp'), variant: 'danger' });
    if (order.customFields?.reservationFailureReason)
        flags.push({ label: tr('orders.flags.reserveFailed'), variant: 'warning' });
    if (order.customFields?.hasCheckFindings)
        flags.push({ label: tr('orders.flags.erpRequirements'), variant: 'warning' });
    return flags;
}

function attentionFor(order: OrderListItem): string {
    return order.state === 'PaymentSettled' ? tr('orders.attention.shipmentOverdue') : '';
}

const untilLabel = (end: string | undefined): string =>
    end ? tr('reservationTerm.list.until', { date: formatDate(end) }) : '';

export function toOrderRows(items: OrderListItem[], ctx: OrderRowContext): OrderListRow[] {
    return items.map(order => {
        const counterparty = order.counterparty;
        const reservationRaw = order.customFields?.reservationState ?? '';
        return {
            id: order.id,
            code: order.code,
            createdAt: order.createdAt,
            customer: counterparty?.shortName ?? '—',
            partner: toPartnerRef(counterparty?.currentPartner),
            inn: counterparty?.inn ?? '',
            priceTypeCode: counterparty?.priceType ?? '',
            manager: lookup(ctx.managers, counterparty?.assignedManagerId, m => m.name),
            branch: lookup(ctx.branches, counterparty?.branchId, b => b.name),
            state: ORDER_STATE_LABEL[order.state] ?? order.state,
            stateVariant: ORDER_STATE_BADGE_VARIANT[order.state] ?? 'neutral',
            flags: flagsFor(order, ctx),
            total: formatMoney(order.totalWithTax, order.currencyCode),
            currencyCode: order.currencyCode,
            placedBy: placedByLabel(order, ctx.managers),
            placedByMeta:
                order.customFields?.placedByAdministratorId || order.customFields?.isExternal
                    ? ''
                    : tr('orders.list.placedByCustomer'),
            reservation: reservationRaw
                ? (ORDER_RESERVATION_STATE_OPTIONS.find(o => o.value === reservationRaw)?.label ??
                  reservationRaw)
                : tr('orders.reservation.none'),
            reservationVariant: ORDER_RESERVATION_STATE_BADGE_VARIANT[reservationRaw] ?? 'neutral',
            reservationUntil: untilLabel(ctx.reservationEnds?.get(order.id)),
            attention: attentionFor(order),
        };
    });
}
