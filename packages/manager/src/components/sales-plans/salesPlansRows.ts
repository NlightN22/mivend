import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { tr } from '../../utils/lazyLabels';
import {
    SALES_PLAN_STATUS_VARIANT,
    type SalesPlanListItem,
    type SalesPlanStatus,
} from '../../api/salesPlans';

export type SalesPlanRow = {
    id: string;
    number: string;
    createdAt: string;
    period: string;
    department: string;
    owner: string;
    basis: string;
    status: string;
    statusVariant: StatusBadgeVariant;
};

export const formatPeriod = (start: string, end: string): string =>
    `${formatDate(start)} – ${formatDate(end)}`;

export function toSalesPlanRows(items: SalesPlanListItem[]): SalesPlanRow[] {
    return items.map(item => ({
        id: item.id,
        number: item.number,
        createdAt: item.createdAt,
        period: formatPeriod(item.periodStart, item.periodEnd),
        department:
            item.departmentName ??
            item.departmentErpId ??
            tr(
                item.modelKindCode === 'distribution'
                    ? 'salesPlans.distributionPlan'
                    : 'salesPlans.companyPlan',
            ),
        owner: item.ownerName ?? '',
        basis: tr(`salesPlans.basis.${item.latestVersion.basis}`),
        status: tr(`salesPlans.status.${item.latestVersion.status}`),
        statusVariant: SALES_PLAN_STATUS_VARIANT[item.latestVersion.status as SalesPlanStatus],
    }));
}
