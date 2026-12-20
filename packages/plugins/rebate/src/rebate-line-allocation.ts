import type { SalesLine } from './rebate-sales-lines';

// Splits a signed total across lines by their weights (absolute base amounts); floors, then the remainder goes to the largest line.
export function allocateAcross(total: number, weights: number[]): number[] {
    const sum = weights.reduce((acc, w) => acc + BigInt(w), 0n);
    if (weights.length === 0 || sum === 0n) throw new Error('Nothing to allocate across');
    const abs = BigInt(Math.abs(total));
    const shares = weights.map(w => (abs * BigInt(w)) / sum);
    const largest = weights.reduce((best, w, i) => (w > weights[best] ? i : best), 0);
    shares[largest] += abs - shares.reduce((acc, s) => acc + s, 0n);
    return shares.map(s => (total < 0 && s !== 0n ? -Number(s) : Number(s)));
}

// Code-point order, the same as the database's "C" collation, so a re-allocation picks the same largest line.
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// One line per document and product: the same pair seen twice (a return naming several realizations) is summed.
export function mergeSalesLines(rows: SalesLine[]): SalesLine[] {
    const merged = new Map<string, SalesLine & { weight: number }>();
    for (const row of rows) {
        const key = `${row.documentId}|${row.productErpId}`;
        const found = merged.get(key);
        if (!found) {
            merged.set(key, { ...row, weight: Math.abs(row.baseAmount) });
            continue;
        }
        found.quantity =
            found.quantity === null || row.quantity === null ? null : found.quantity + row.quantity;
        found.baseAmount += row.baseAmount;
        if (found.weightGrams != null || row.weightGrams != null) {
            found.weightGrams =
                found.weightGrams == null || row.weightGrams == null
                    ? null
                    : found.weightGrams + row.weightGrams;
        }
        found.documentNumber ??= row.documentNumber;
        if (Math.abs(row.baseAmount) > found.weight) {
            found.weight = Math.abs(row.baseAmount);
            found.baseDocumentId = row.baseDocumentId;
        }
    }
    return [...merged.values()]
        .map(entry => ({
            documentId: entry.documentId,
            documentType: entry.documentType,
            documentDate: entry.documentDate,
            documentNumber: entry.documentNumber,
            baseDocumentId: entry.baseDocumentId,
            productErpId: entry.productErpId,
            quantity: entry.quantity,
            baseAmount: entry.baseAmount,
            ...(entry.weightGrams === undefined ? {} : { weightGrams: entry.weightGrams }),
        }))
        .sort(
            (a, b) =>
                compareText(a.documentId, b.documentId) ||
                compareText(a.productErpId, b.productErpId),
        );
}

export function formatQuantity(thousandths: number | null): string | null {
    if (thousandths === null) return null;
    const abs = Math.abs(thousandths);
    const fraction = String(abs % 1000).padStart(3, '0');
    return `${thousandths < 0 ? '-' : ''}${Math.floor(abs / 1000)}.${fraction}`;
}
