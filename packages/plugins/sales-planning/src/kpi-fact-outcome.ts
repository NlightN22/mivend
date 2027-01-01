import type { CountMonth } from './count-fact-plan';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import { factOfLines, outsideOfLines, type FactLine, type FactTable } from './sales-plan-fact-calc';

export interface FactOutcome {
    fact: number | null;
    reason: string | null;
    outside: number | null;
    // The figure is revenue of sale lines without VAT, services not counted.
    linesWithoutVat?: boolean;
    // Gross profit only: how many sale lines have a cost; null for every other fact.
    coverage?: LineCoverage | null;
    // Weight KPIs: sale lines of the figure without a weight, left out of it.
    linesWithoutWeight?: number;
    // Count KPIs: the month the figure is of and the series of started months, never summed.
    count?: { month: string; months: CountMonth[] };
}

export interface LineCoverage {
    linesTotal: number;
    linesWithCost: number;
    linesEstimated: number;
}

export type Outcomes = (lineId: number) => FactOutcome;

export const noFact =
    (reason: string): Outcomes =>
    () => ({ fact: null, reason, outside: null });

export interface OutcomeInput {
    lines: readonly SalesPlanLine[];
    managers: FactTable | null;
    customers: FactTable | null;
    territory: boolean;
    linesWithoutVat: boolean;
}

export function factOutcomes(input: OutcomeInput): Outcomes {
    const lines: FactLine[] = input.lines.map(line => ({
        id: line.id as number,
        parentLineId: line.parentLineId,
        kind: line.kind,
        subjectId: line.subjectId,
    }));
    const fact = factOfLines(lines, input.managers, input.customers, input.territory);
    const outside = input.territory
        ? outsideOfLines(lines, input.managers, fact)
        : new Map<number, number>();
    // A scoped viewer's table omits the customers outside the scope: a missing figure is hidden, not a failure.
    const hidden = [input.managers, input.customers].some(t => t !== null && !t.complete);
    return lineId => {
        const value = fact.get(lineId) ?? null;
        return {
            fact: value,
            reason: value === null ? (hidden ? 'customers hidden' : 'analytics unavailable') : null,
            outside: outside.get(lineId) ?? null,
            linesWithoutVat: value !== null && input.linesWithoutVat,
        };
    };
}
