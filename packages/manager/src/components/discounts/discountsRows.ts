import type { StatusBadgeVariant } from '@mivend/ui-kit';
import {
    DISCOUNT_STATUS_BADGE_VARIANT,
    DISCOUNT_STATUS_OPTIONS,
    type DiscountStatus,
} from '../../api/discounts';
import type { DiscountRegistryItem } from '../../api/discountsList';
import { tr } from '../../utils/lazyLabels';
import { benefitText, benefitTypeLabel } from '../special-terms/benefit';

export type DiscountRow = {
    id: string;
    number: string;
    createdAt: string;
    customer: string;
    // Named recipients, each leading to its partner; empty when the cell is a phrase.
    customers: Array<{ key: string; name: string }>;
    counterpartyIds: string[];
    scope: string;
    partner: string;
    initiator: string;
    shared: boolean;
    // Null only in an unfinished draft.
    priceType: string | null;
    productGroup: string;
    percent: number | null;
    benefit: string;
    validFrom: string | null;
    validTo: string | null;
    status: DiscountStatus;
    statusLabel: string;
    statusVariant: StatusBadgeVariant;
    justification: string | null;
    title: string | null;
    contract: string | null;
    commitment: string | null;
    belowFloor: boolean;
    // Null for ERP-pushed rules, which a person cannot renew from the portal.
    ruleErpId: string | null;
};

// Display-only copy of the server's threshold (EXPIRING_SOON_DAYS); the server alone filters by it.
const EXPIRING_SOON_DAYS = 14;

// Decided or waiting entries keep their stored status; only a materialized one is derived from validTo.
const STORED_STATUSES = new Set(['draft', 'pending', 'rejected', 'returned', 'cancelled']);

function displayStatus(item: DiscountRegistryItem, now: number): DiscountStatus {
    if (STORED_STATUSES.has(item.status)) return item.status as DiscountStatus;
    if (item.stoppedAt) return 'stopped';
    if (item.frozenAt) return 'frozen';
    const validTo = new Date(item.validTo ?? 0).getTime();
    if (validTo < now) return 'expired';
    return validTo - now < EXPIRING_SOON_DAYS * 86_400_000 ? 'expiring-soon' : 'active';
}

function customerLabel(ids: string[] | null, namesById: Map<string, string>): string {
    if (!ids || ids.length === 0) return tr('discounts.rows.allCustomers');
    return ids.map(id => namesById.get(id) ?? id).join(', ');
}

// Personal means exactly one customer; any other set (or company-wide) reaches other customers too.
function scopeLabel(ids: string[] | null): string {
    if (!ids || ids.length === 0) return tr('discounts.rows.allCustomers');
    return ids.length === 1
        ? tr('discounts.rows.personal')
        : tr('discounts.rows.sharedWithMore', { count: ids.length - 1 });
}

// A portal rule's erpId is portal-<grant request uuid> (DiscountGrantWorkRequestService).
export function toDiscountRows(
    items: DiscountRegistryItem[],
    namesById: Map<string, string>,
    now: number = Date.now(),
): DiscountRow[] {
    return items.map(item => {
        const status = displayStatus(item, now);
        // A draft without counterparties has not said whom it is for, which is not "everyone".
        const unnamed = status === 'draft' && !item.counterpartyIds?.length;
        return {
            id: item.id,
            number: item.number,
            createdAt: item.createdAt,
            customer: unnamed ? '—' : customerLabel(item.counterpartyIds, namesById),
            customers: (item.counterpartyIds ?? []).map(id => ({
                key: id,
                name: namesById.get(id) ?? id,
            })),
            counterpartyIds: item.counterpartyIds ?? [],
            scope: unnamed ? '—' : scopeLabel(item.counterpartyIds),
            partner: item.partnerNames ?? '—',
            initiator: item.initiatorName ?? '—',
            shared: (item.counterpartyIds?.length ?? 0) !== 1,
            priceType: item.priceTypeCode
                ? (namesById.get(item.priceTypeCode) ?? item.priceTypeCode)
                : null,
            productGroup: item.facetValueCode
                ? (namesById.get(item.facetValueCode) ?? item.facetValueCode)
                : tr('discounts.rows.allProducts'),
            percent: item.percent,
            benefit:
                item.benefitType === 'fixed-price'
                    ? `${benefitTypeLabel(item.benefitType)} ${benefitText(item)}`
                    : benefitTypeLabel(item.benefitType),
            validFrom: item.validFrom,
            validTo: item.validTo,
            status,
            statusLabel: DISCOUNT_STATUS_OPTIONS.find(o => o.value === status)?.label ?? status,
            statusVariant: DISCOUNT_STATUS_BADGE_VARIANT[status],
            justification: item.justification,
            title: item.title,
            contract: item.contractNumber,
            commitment: item.commitmentNumber,
            belowFloor: item.allowsBelowFloor,
            ruleErpId: item.discountRuleId ? item.ruleErpId : null,
        };
    });
}
