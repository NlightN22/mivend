import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import { factOfLines, outsideOfLines, type FactLine, type FactTable } from './sales-plan-fact-calc';

export interface FactOutcome {
    fact: number | null;
    reason: string | null;
    outside: number | null;
    // The figure is revenue of sale lines without VAT, services not counted.
    linesWithoutVat?: boolean;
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
    // Product rules outside a territory plan: analytics cannot count them for all customers of a manager.
    customersOnly: boolean;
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
    const kinds = new Map(lines.map(line => [line.id, line.kind]));
    return lineId => {
        const value = fact.get(lineId) ?? null;
        const missing =
            input.customersOnly && kinds.get(lineId) !== 'customer'
                ? 'product rules by manager not supported'
                : 'analytics unavailable';
        return {
            fact: value,
            reason: value === null ? missing : null,
            outside: outside.get(lineId) ?? null,
            linesWithoutVat: value !== null && input.linesWithoutVat,
        };
    };
}
