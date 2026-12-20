import type { SalesLine } from './rebate-sales-lines';

// A return lowers the sale it names; a return without a named sale stands alone.
export const saleOf = (line: SalesLine): string =>
    line.documentType === 'return' ? (line.baseDocumentId ?? line.documentId) : line.documentId;

export const saleIds = (lines: SalesLine[]): string[] => [...new Set(lines.map(saleOf))];

export interface Unpaid {
    amount: number;
    grams: number;
}

// Per sale the paid fraction applies to what is left after its returns; a sale the ledger does not know counts as unpaid.
export function unpaidOf(lines: SalesLine[], shares: Map<string, number>): Unpaid {
    const sales = new Map<string, Unpaid>();
    for (const line of lines) {
        const sum = sales.get(saleOf(line)) ?? { amount: 0, grams: 0 };
        sum.amount += line.baseAmount;
        sum.grams += line.weightGrams ?? 0;
        sales.set(saleOf(line), sum);
    }
    let amount = 0;
    let grams = 0;
    for (const [sale, sum] of sales) {
        const open = 1 - Math.min(Math.max(shares.get(sale) ?? 0, 0), 1);
        amount += Math.round(sum.amount * open);
        grams += sum.grams * open;
    }
    return { amount, grams };
}
