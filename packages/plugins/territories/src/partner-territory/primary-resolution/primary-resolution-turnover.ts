import type { RequestContext } from '@vendure/core';
import type { SalesClientTotalsService } from '@mivend/plugin-analytics';

import type { TurnoverBook } from './primary-resolution-rules';

// The last 12 complete calendar months before the run date (UTC); `to` is exclusive.
export function turnoverWindow(runDate: string): { from: Date; to: Date } {
    const [year, month] = runDate.split('-').map(Number);
    return {
        from: new Date(Date.UTC(year, month - 1 - 12, 1)),
        to: new Date(Date.UTC(year, month - 1, 1)),
    };
}

// Null when the analytics service does not answer; the caller marks those partners degraded.
export async function loadTurnoverBook(
    sales: SalesClientTotalsService,
    ctx: RequestContext,
    counterpartyErpIds: readonly string[],
    runDate: string,
): Promise<TurnoverBook | null> {
    const rows = await sales.netByCounterparty(ctx, counterpartyErpIds, turnoverWindow(runDate));
    if (rows === null) return null;
    const book: TurnoverBook = new Map();
    for (const row of rows) {
        const byCurrency = book.get(row.counterpartyErpId) ?? new Map<string, number>();
        byCurrency.set(row.currency, (byCurrency.get(row.currency) ?? 0) + Number(row.amount));
        book.set(row.counterpartyErpId, byCurrency);
    }
    return book;
}
