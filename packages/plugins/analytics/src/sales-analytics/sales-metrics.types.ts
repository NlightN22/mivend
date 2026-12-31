import type { OrderGranularity } from '../order-analytics/order-metrics.types';

export type SalesDimension =
    | 'NONE'
    | 'COUNTERPARTY'
    | 'ORGANIZATION'
    | 'CONTRACT'
    | 'COUNTERPARTY_MANAGER'
    | 'COUNTERPARTY_SET'
    | 'MANUFACTURER';

export interface SalesMetricsFilters {
    counterpartyIds: string[];
    organizationIds: string[];
    contractIds: string[];
    counterpartyManagerIds: string[];
    excludeCounterpartyIds: string[];
    excludeOrganizationIds: string[];
    excludeContractIds: string[];
    excludeCounterpartyManagerIds: string[];
    // Held back from the wire unless the customer group filters are switched on.
    counterpartyGroupIds: string[];
    excludeCounterpartyGroupIds: string[];
    // Product filter: the figures become line sums without VAT.
    manufacturerIds: string[];
}

export interface SalesCounterpartySet {
    setId: string;
    counterpartyIds: string[];
}

export interface SalesMetricsRequest extends SalesMetricsFilters {
    // Required with the COUNTERPARTY_SET dimension, rejected with any other.
    counterpartySets?: SalesCounterpartySet[];
    mainManagerOnly: boolean;
    from: Date;
    to: Date;
    granularity: OrderGranularity;
    dimension: SalesDimension;
    timeZone: string;
}

export interface SalesAmount {
    amount: string;
    amountExcludingVatBasis: string;
    documentCount: number;
    documentsWithoutAmount: number;
}

export interface SalesTurnoverRow {
    periodStart: Date | null;
    dimensionId: string;
    currency: string;
    sales: SalesAmount;
    returns: SalesAmount;
    corrections: SalesAmount;
    netSales: SalesAmount;
}

export interface SalesTurnover {
    rows: SalesTurnoverRow[];
    correctionsWithoutEffect: number;
    unresolvedCurrencies: string[];
}

export interface SalesChange {
    amount: string;
    delta: string;
    // Empty when the compared bucket has no amount.
    percent: string;
}

export interface SalesDynamicsRow {
    periodStart: Date | null;
    dimensionId: string;
    currency: string;
    amount: string;
    documentCount: number;
    previous: SalesChange;
    yearAgo: SalesChange;
}

export interface SalesDynamics {
    rows: SalesDynamicsRow[];
    previousFrom: Date | null;
    previousTo: Date | null;
    yearAgoFrom: Date | null;
    yearAgoTo: Date | null;
    correctionsWithoutEffect: number;
    unresolvedCurrencies: string[];
}
