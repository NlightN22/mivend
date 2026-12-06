import type { GrossProfitRow } from '@mivend/plugin-analytics';

import { decimalToMinor } from './sales-plan-fact-calc';

export interface GrossProfitFigures {
    profit: Map<string, number>;
    total: Map<string, number>;
    withCost: Map<string, number>;
    estimated: Map<string, number>;
}

export const newFigures = (): GrossProfitFigures => ({
    profit: new Map(),
    total: new Map(),
    withCost: new Map(),
    estimated: new Map(),
});

const bump = (map: Map<string, number>, id: string, value: number): void => {
    map.set(id, (map.get(id) ?? 0) + value);
};

// Adds the answer rows per customer; false when a row is not in the management currency or its profit is malformed: no figure then, never a mixed one.
export function addRows(into: GrossProfitFigures, rows: readonly GrossProfitRow[]): boolean {
    for (const row of rows) {
        const minor = row.grossProfit === null ? null : decimalToMinor(row.grossProfit);
        if (minor === null) return false;
        bump(into.profit, row.dimensionId, minor);
        bump(into.total, row.dimensionId, row.coverage.linesTotal);
        bump(into.withCost, row.dimensionId, row.coverage.linesWithCost);
        bump(into.estimated, row.dimensionId, row.coverage.linesEstimated);
    }
    return true;
}
