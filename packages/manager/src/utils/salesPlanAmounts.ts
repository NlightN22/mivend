import type { StatusBadgeVariant } from '@mivend/ui-kit';

// Typed amounts are major units with a dot or a comma; the server keeps minor units.
export function parseMajorToMinor(text: string): number | null {
    const cleaned = text.replace(/[\s ]/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const minor = Math.round(Number(cleaned) * 100);
    return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToInputText(minor: number): string {
    const major = minor / 100;
    return Number.isInteger(major) ? String(major) : major.toFixed(2);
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
