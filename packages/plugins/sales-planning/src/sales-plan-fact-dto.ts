import type { CountMonth } from './count-fact-plan';
import type { LineCoverage } from './kpi-fact-outcome';
import type { PlanBasis } from './types';

export interface SalesPlanFactRowDto {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    // Territory plans: the assignee's turnover outside the territory members; null elsewhere or when unknown.
    outsideFact: number | null;
    // Why there is no figure: unsupported filter, empty slice set, no fact source, no analytics right or analytics unavailable.
    unavailableReason: string | null;
    // True when the figure is revenue of sale lines without VAT, services not counted.
    linesWithoutVat: boolean;
    // Gross profit only: sale lines of the figure and how many have a cost; null for other facts.
    coverage: LineCoverage | null;
    // Count KPIs: the month the figure is of, the customers of the node that day and the figures of every started month.
    factMonth: string | null;
    factBase: number | null;
    months: CountMonth[] | null;
    // The earliest day a range change took customers from the territory and no revision covers it (ISO date).
    rangeChangedOn: string | null;
    computedAt: Date;
}

export interface SalesPlanFactDto {
    versionId: string;
    basis: PlanBasis;
    rows: SalesPlanFactRowDto[];
}
