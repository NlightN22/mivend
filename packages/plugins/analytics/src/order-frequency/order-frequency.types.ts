export interface OrderFrequencySet {
    setId: string;
    counterpartyIds: string[];
}

export interface OrderFrequencyRequest {
    from: Date;
    to: Date;
    timeZone: string;
    customerIds: string[];
    counterpartySets?: OrderFrequencySet[];
    limit: number;
}

export interface OrderFrequencyWireRow {
    dimensionId: string;
    currency: string;
    orderCount: string | number;
    ordersWithoutAmount: string | number;
    amount: string;
    averageCheck: string;
    medianIntervalDays: string;
    intervalCount: string | number;
}

export interface OrderFrequencyRow {
    dimensionId: string;
    currency: string;
    orderCount: number;
    ordersWithoutAmount: number;
    amount: string;
    averageCheck: string | null;
    medianIntervalDays: string | null;
    intervalCount: number;
}
