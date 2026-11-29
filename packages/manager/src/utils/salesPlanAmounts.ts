import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { moneyTag } from '../i18n/format';

// Typed amounts are major units, grouped like the table shows them; the server keeps minor units.
// With both separators the earlier one groups thousands; a lone comma is a decimal comma.
export function parseMajorToMinor(text: string): number | null {
    const compact = text.replace(/\s/g, '');
    const comma = compact.indexOf(',');
    const dot = compact.indexOf('.');
    const cleaned =
        comma >= 0 && dot >= 0
            ? comma < dot
                ? compact.replace(/,/g, '')
                : compact.replace(/\./g, '').replace(',', '.')
            : compact.replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const minor = Math.round(Number(cleaned) * 100);
    return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToInputText(minor: number): string {
    return new Intl.NumberFormat(moneyTag(), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(minor / 100);
}

// Over allocated reads as a problem; a free remainder is only information.
export function remainderVariant(remainder: number): StatusBadgeVariant {
    if (remainder < 0) return 'danger';
    return remainder === 0 ? 'success' : 'neutral';
}

// The bottom-up gap: what the owner proposed against what counts; null while nothing was proposed.
export function proposalGap(proposal: number | null, amount: number): number | null {
    return proposal === null ? null : proposal - amount;
}
