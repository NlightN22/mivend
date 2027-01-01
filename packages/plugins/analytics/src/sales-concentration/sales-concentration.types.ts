import type { SalesMetricsRequest } from '../sales-analytics/sales-metrics.types';

export type AbcClass = 'A' | 'B' | 'C';

export interface ConcentrationRequest {
    query: SalesMetricsRequest;
    classAPercent: number;
    classBPercent: number;
    limit: number;
}

export interface ConcentrationRow {
    dimensionId: string;
    currency: string;
    rank: number;
    amount: string;
    share: string;
    cumulativeShare: string;
    abcClass: AbcClass;
}

export interface ConcentrationClassTotal {
    currency: string;
    abcClass: AbcClass;
    count: number;
    amount: string;
    share: string;
}

export interface ConcentrationTotal {
    currency: string;
    amount: string;
    rankedCount: number;
    notPositiveCount: number;
}

export interface SalesConcentrationResult {
    rows: ConcentrationRow[];
    classes: ConcentrationClassTotal[];
    totals: ConcentrationTotal[];
    unresolvedCurrencies: string[];
}
