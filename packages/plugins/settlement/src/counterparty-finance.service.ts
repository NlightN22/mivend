import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError, ctxQueryBounded, toAlphaCurrency } from 'shared';

import { AGING_BUCKETS_SQL, DEBT_BY_CUSTOMER_SQL } from './manager-card-aging.sql';
import type {
    AgingBucketsRow,
    CounterpartyCurrencyFigures,
    CounterpartyFinanceBatch,
    CounterpartyFinanceRow,
} from './counterparty-finance.types';

export const FINANCE_MAX_COUNTERPARTIES = 500;
const MAX_CURRENCIES = 50;

const DATA_AT_SQL = `
    SELECT b."counterpartyId" AS cp, MAX(b."updatedAt") AS "dataAt"
    FROM settlement_balance b
    WHERE b."counterpartyId" = ANY($1::text[]) AND NOT b."isDeleted"
    GROUP BY b."counterpartyId"`;

// The newest balance write company-wide: the freshness of the exchange itself, since 1C sends only changes.
const EXCHANGE_AT_SQL = `SELECT MAX("updatedAt") AS "at" FROM settlement_balance`;

type Row = Record<string, unknown>;
const num = (v: unknown): number => Number(v ?? 0);

// One batched read of the ledger figures of a counterparty set: the manager card's debt and aging SQL, never recomputed from orders.
// A counterparty without a balance row is absent from `rows` (unknown, not zero).
@Injectable()
export class CounterpartyFinanceService {
    constructor(private readonly connection: TransactionalConnection) {}

    async read(
        ctx: RequestContext,
        counterpartyIds: readonly string[],
    ): Promise<CounterpartyFinanceBatch> {
        if (counterpartyIds.length > FINANCE_MAX_COUNTERPARTIES)
            throw new QueryTooLargeError(FINANCE_MAX_COUNTERPARTIES);
        if (counterpartyIds.length === 0) return { rows: [], aging: [] };
        const ids = [...counterpartyIds];
        const ceiling = FINANCE_MAX_COUNTERPARTIES * MAX_CURRENCIES;
        const [debts, buckets, dataAt] = await Promise.all([
            this.query(ctx, DEBT_BY_CUSTOMER_SQL, ids, ceiling),
            this.query(ctx, AGING_BUCKETS_SQL, ids, MAX_CURRENCIES),
            this.query(ctx, DATA_AT_SQL, ids, FINANCE_MAX_COUNTERPARTIES),
        ]);
        const figures = new Map<string, Map<string, CounterpartyCurrencyFigures>>();
        for (const r of debts) {
            const id = String(r.counterpartyId);
            const currency = toAlphaCurrency(String(r.currency));
            const perCurrency = figures.get(id) ?? new Map<string, CounterpartyCurrencyFigures>();
            const acc = perCurrency.get(currency) ?? { currency, balanceMinor: 0, overdueMinor: 0 };
            acc.balanceMinor += num(r.balance);
            acc.overdueMinor += num(r.overdue);
            perCurrency.set(currency, acc);
            figures.set(id, perCurrency);
        }
        const rows: CounterpartyFinanceRow[] = dataAt.map(r => ({
            counterpartyId: String(r.cp),
            figures: [...(figures.get(String(r.cp))?.values() ?? [])],
            dataAt: new Date(r.dataAt as string),
        }));
        return { rows, aging: mergeAging(buckets) };
    }

    async exchangeAsOf(ctx: RequestContext): Promise<Date | null> {
        const rows = await ctxQueryBounded<Row>(this.connection, ctx, EXCHANGE_AT_SQL, [], 1);
        return rows[0]?.at ? new Date(rows[0].at as string) : null;
    }

    private query(
        ctx: RequestContext,
        sql: string,
        ids: string[],
        ceiling: number,
    ): Promise<Row[]> {
        return ctxQueryBounded<Row>(this.connection, ctx, sql, [ids], ceiling);
    }
}

function mergeAging(rows: Row[]): AgingBucketsRow[] {
    const byCurrency = new Map<string, AgingBucketsRow>();
    for (const r of rows) {
        const currency = toAlphaCurrency(String(r.currency));
        const acc = byCurrency.get(currency) ?? {
            currency,
            notDueMinor: 0,
            overdue1to30Minor: 0,
            overdue31to60Minor: 0,
            overdueOver60Minor: 0,
        };
        acc.notDueMinor += num(r.notDue);
        acc.overdue1to30Minor += num(r.d1to30);
        acc.overdue31to60Minor += num(r.d31to60);
        acc.overdueOver60Minor += num(r.over60);
        byCurrency.set(currency, acc);
    }
    return [...byCurrency.values()];
}
