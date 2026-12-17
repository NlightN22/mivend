import type { DiscountBonusFigures, DiscountBonusRow } from '../../api/discountBonus';
import { formatAmount } from './orderAnalyticsTable';

export interface DiscountBonusTableRow {
    [key: string]: unknown;
    key: string;
    title: string;
    revenueNet: string;
    discount: string | null;
    discountShare: string | null;
    retroBonus: string;
    retroBonusShare: string | null;
    isTotal: boolean;
}

export const DISCOUNT_AMOUNT_FIELDS = new Set([
    'revenueNet',
    'discount',
    'discountShare',
    'retroBonus',
    'retroBonusShare',
]);

const figures = (f: DiscountBonusFigures): DiscountBonusFigures => ({
    revenueNet: f.revenueNet,
    discount: f.discount,
    discountShare: f.discountShare,
    retroBonus: f.retroBonus,
    retroBonusShare: f.retroBonusShare,
});

export function toDiscountRows(
    rows: DiscountBonusRow[],
    labelOfNothing: string,
    labelWithoutPartner: string,
): DiscountBonusTableRow[] {
    return rows.map(row => ({
        key: row.withoutPartner ? 'without-partner' : row.dimensionId || 'none',
        title: row.withoutPartner ? labelWithoutPartner : row.label || labelOfNothing,
        isTotal: false,
        ...figures(row),
    }));
}

export const toTotalRow = (total: DiscountBonusFigures, label: string): DiscountBonusTableRow => ({
    key: 'total',
    title: label,
    isTotal: true,
    ...figures(total),
});

const money = (value: string | null, locale: string): string =>
    value === null ? '' : formatAmount(value, locale);
const percent = (value: string | null, locale: string): string =>
    value === null ? '' : `${formatAmount(value, locale)} %`;

export function formatDiscountRow(
    row: DiscountBonusTableRow,
    locale: string,
): DiscountBonusTableRow {
    return {
        ...row,
        revenueNet: money(row.revenueNet, locale),
        discount: money(row.discount, locale),
        discountShare: percent(row.discountShare, locale),
        retroBonus: money(row.retroBonus, locale),
        retroBonusShare: percent(row.retroBonusShare, locale),
    };
}
