import type { GrossProfitRow } from '../gross-profit/gross-profit.types';
import { addMoney, percentOf } from './report-decimal';
import type { DiscountBonusFigures, DiscountBonusRow } from './discount-bonus-report.types';

interface Raw {
    revenueNet: string;
    retroBonus: string;
    discount: string | null;
}

export interface RawFigures {
    byId: Map<string, Raw>;
    otherCurrencyRows: number;
    discountLinesUnknown: number;
}

const zero = (): Raw => ({ revenueNet: '0.00', retroBonus: '0.00', discount: null });

function plus(into: Raw, from: Raw): void {
    into.revenueNet = addMoney(into.revenueNet, from.revenueNet);
    into.retroBonus = addMoney(into.retroBonus, from.retroBonus);
    if (from.discount !== null) into.discount = addMoney(into.discount ?? '0.00', from.discount);
}

// Only management-currency rows carry a retro bonus; the others are counted and left out, never added.
export function rawFigures(rows: GrossProfitRow[], withDiscounts: boolean): RawFigures {
    const byId = new Map<string, Raw>();
    let otherCurrencyRows = 0;
    let discountLinesUnknown = 0;
    for (const row of rows) {
        if (row.retroBonus === null) {
            otherCurrencyRows += 1;
            continue;
        }
        const raw = byId.get(row.dimensionId) ?? {
            ...zero(),
            discount: withDiscounts ? '0.00' : null,
        };
        plus(raw, {
            revenueNet: row.revenueNet,
            retroBonus: row.retroBonus,
            discount: withDiscounts ? (row.discount ?? '0.00') : null,
        });
        byId.set(row.dimensionId, raw);
        if (withDiscounts) discountLinesUnknown += row.discountLinesUnknown;
    }
    return { byId, otherCurrencyRows, discountLinesUnknown };
}

// Moves the figures of one id to the id given by `regroup` (counterparty to partner), adding what lands together.
export function regroup(byId: Map<string, Raw>, target: (id: string) => string): Map<string, Raw> {
    const grouped = new Map<string, Raw>();
    for (const [id, raw] of byId) {
        const key = target(id);
        const into = grouped.get(key) ?? {
            ...zero(),
            discount: raw.discount === null ? null : '0.00',
        };
        plus(into, raw);
        grouped.set(key, into);
    }
    return grouped;
}

export function figuresOf(raw: Raw): DiscountBonusFigures {
    return {
        revenueNet: raw.revenueNet,
        retroBonus: raw.retroBonus,
        discount: raw.discount,
        discountShare:
            raw.discount === null
                ? null
                : percentOf(raw.discount, addMoney(raw.revenueNet, raw.discount)),
        retroBonusShare: percentOf(raw.retroBonus, raw.revenueNet),
    };
}

export function totalOf(byId: Map<string, Raw>): DiscountBonusFigures | null {
    if (byId.size === 0) return null;
    const total = zero();
    for (const raw of byId.values()) plus(total, raw);
    return figuresOf(total);
}

export function sortedRows(
    byId: Map<string, Raw>,
    label: (id: string) => string,
): DiscountBonusRow[] {
    return [...byId.entries()]
        .map(([dimensionId, raw]) => ({
            dimensionId,
            label: label(dimensionId),
            withoutPartner: false,
            ...figuresOf(raw),
        }))
        .sort(
            (a, b) => Number(b.revenueNet) - Number(a.revenueNet) || a.label.localeCompare(b.label),
        );
}
