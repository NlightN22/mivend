export interface CounterpartyCurrencyFigures {
    currency: string;
    balanceMinor: number;
    overdueMinor: number;
}

export interface CounterpartyFinanceRow {
    counterpartyId: string;
    figures: CounterpartyCurrencyFigures[];
    dataAt: Date;
}

export interface AgingBucketsRow {
    currency: string;
    notDueMinor: number;
    overdue1to30Minor: number;
    overdue31to60Minor: number;
    overdueOver60Minor: number;
}

export interface CounterpartyFinanceBatch {
    rows: CounterpartyFinanceRow[];
    aging: AgingBucketsRow[];
}
