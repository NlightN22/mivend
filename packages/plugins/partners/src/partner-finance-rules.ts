import type {
    PartnerFinanceCounterpartyDto,
    PartnerFinanceCurrencyDto,
    PartnerFinanceDto,
} from './types';
import { parseLimitMinor } from './limit-change/contract-limit-caps';

export interface FinanceCounterpartyRef {
    counterpartyId: string;
    name: string;
    inn: string | null;
    isActive: boolean;
    creditLimit: string | number | null;
}

export interface FinanceLedgerRow {
    counterpartyId: string;
    dataAt: Date;
    figures: Array<{ currency: string; balanceMinor: number; overdueMinor: number }>;
}

export interface FinanceAgingRow {
    currency: string;
    notDueMinor: number;
    overdue1to30Minor: number;
    overdue31to60Minor: number;
    overdueOver60Minor: number;
}

// Credit used is the positive ledger balance in the limit currency, counted per counterparty (one customer's overpayment never offsets another's debt).
export const debtOf = (balanceMinor: number): number => Math.max(balanceMinor, 0);

const wholeUnitsToMinor = (value: string | number | null): number =>
    value === null ? 0 : Math.round(Number(value) * 100);

function counterpartyRow(
    ref: FinanceCounterpartyRef,
    ledger: FinanceLedgerRow | undefined,
    limitCurrency: string,
): PartnerFinanceCounterpartyDto {
    const figures = (ledger?.figures ?? []).map(f => ({
        currency: f.currency,
        balanceMinor: f.balanceMinor,
        debtMinor: debtOf(f.balanceMinor),
        overdueMinor: f.overdueMinor,
    }));
    const limitMinor = wholeUnitsToMinor(ref.creditLimit);
    return {
        counterpartyId: ref.counterpartyId,
        name: ref.name,
        inn: ref.inn,
        isActive: ref.isActive,
        hasData: ledger !== undefined,
        dataAsOf: ledger?.dataAt ?? null,
        limitMinor: limitMinor > 0 ? limitMinor : null,
        usedMinor: ledger
            ? (figures.find(f => f.currency === limitCurrency)?.debtMinor ?? 0)
            : null,
        figures,
    };
}

// Money is never summed across currencies; the limit is judged in the limit currency only, and a counterparty with no ledger row stays unknown (counted, not summed as zero).
export function aggregatePartnerFinance(input: {
    partnerId: string;
    limitCurrency: string;
    partnerLimit: string | null;
    counterparties: FinanceCounterpartyRef[];
    ledger: FinanceLedgerRow[];
    aging: FinanceAgingRow[];
    exchangeAsOf?: Date | null;
}): PartnerFinanceDto {
    const byId = new Map(input.ledger.map(r => [r.counterpartyId, r]));
    const rows = input.counterparties.map(ref =>
        counterpartyRow(ref, byId.get(ref.counterpartyId), input.limitCurrency),
    );
    const known = rows.filter(r => r.hasData);
    const sums = new Map<string, PartnerFinanceCurrencyDto>();
    for (const row of known) {
        for (const f of row.figures) {
            const acc = sums.get(f.currency) ?? emptyCurrency(f.currency, input.aging);
            acc.balanceMinor += f.balanceMinor;
            acc.debtMinor += f.debtMinor;
            acc.overdueMinor += f.overdueMinor;
            sums.set(f.currency, acc);
        }
    }
    const limitMinor = parseLimitMinor(input.partnerLimit);
    const hasCredit = limitMinor > 0;
    const usedMinor = known.length ? (sums.get(input.limitCurrency)?.debtMinor ?? 0) : null;
    const dates = known.flatMap(r => (r.dataAsOf ? [r.dataAsOf.getTime()] : []));
    return {
        partnerId: input.partnerId,
        limitCurrency: input.limitCurrency,
        hasCredit,
        creditLimitMinor: hasCredit ? limitMinor : null,
        usedMinor,
        availableMinor: hasCredit && usedMinor !== null ? limitMinor - usedMinor : null,
        currencies: [...sums.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
        counterparties: rows,
        counterpartiesVisible: rows.length,
        counterpartiesWithoutData: rows.length - known.length,
        dataAsOf: dates.length ? new Date(Math.min(...dates)) : null,
        exchangeAsOf: input.exchangeAsOf ?? null,
    };
}

function emptyCurrency(currency: string, aging: FinanceAgingRow[]): PartnerFinanceCurrencyDto {
    const a = aging.find(r => r.currency === currency);
    return {
        currency,
        balanceMinor: 0,
        debtMinor: 0,
        overdueMinor: 0,
        notDueMinor: a?.notDueMinor ?? 0,
        overdue1to30Minor: a?.overdue1to30Minor ?? 0,
        overdue31to60Minor: a?.overdue31to60Minor ?? 0,
        overdueOver60Minor: a?.overdueOver60Minor ?? 0,
    };
}
