import { moneyTag } from '../i18n/format';

export const COUNT_UNIT = 'count';
export const isCountKpi = (kpi: { unit: string } | null | undefined): boolean =>
    kpi?.unit === COUNT_UNIT;

export const isPointsKpi = (
    kpi: { count?: { countingUnit: string } | null } | null | undefined,
): boolean => kpi?.count?.countingUnit === 'delivery-point';

// A count is a whole number of units: at most nine digits, grouping spaces allowed.
export function parseCount(text: string): number | null {
    const compact = text.replace(/\s/g, '');
    return /^\d{1,9}$/.test(compact) ? Number(compact) : null;
}

export const formatCount = (value: number): string =>
    new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 0 }).format(value);

// The share of the total base the plan covers; null while there is no base to share.
export function plannedCoverage(amount: number, totalBase: number | null): string | null {
    if (!totalBase) return null;
    return new Intl.NumberFormat(moneyTag(), {
        style: 'percent',
        maximumFractionDigits: 1,
    }).format(amount / totalBase);
}

export function exceedsBase(
    line: { amount: number; targetAmount: number; proposalAmount: number | null },
    totalBase: number | null,
): boolean {
    if (totalBase === null) return false;
    return [line.amount, line.targetAmount, line.proposalAmount ?? 0].some(v => v > totalBase);
}
