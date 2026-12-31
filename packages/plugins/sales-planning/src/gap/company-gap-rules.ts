import { assignmentTotals } from '../assignment/company-assignment-rules';

// counted: added to the departments' sum; every other state is shown with its reason and never added.
export type GapDepartmentState = 'counted' | 'notApproved' | 'otherPeriod' | 'otherBasis';

export interface GapDepartmentRow {
    departmentErpId: string;
    departmentName: string;
    planId: string;
    number: string;
    // Null for a plan that is not counted: only approved amounts are shown.
    amount: number | null;
    state: GapDepartmentState;
}

export interface CompanyGapKpi {
    metric: string;
    metricName: string;
    // Minor units of money, or grams for a weight KPI.
    unit: string;
    companyAmount: number;
    departmentsAmount: number;
    // Company minus departments: positive is a part of the company plan nobody distributed, negative is a surplus.
    gap: number;
    // Given to the heads of territories by the company plan, and what is not given yet (information only).
    assignedToHeads: number;
    notAssigned: number;
    departments: GapDepartmentRow[];
}

export function companyGapKpi(
    metric: string,
    metricName: string,
    unit: string,
    companyAmount: number,
    departments: readonly GapDepartmentRow[],
    assignedToHeads = 0,
): CompanyGapKpi {
    const departmentsAmount = departments.reduce(
        (sum, row) => (row.state === 'counted' ? sum + (row.amount ?? 0) : sum),
        0,
    );
    return {
        metric,
        metricName,
        unit,
        companyAmount,
        departmentsAmount,
        gap: companyAmount - departmentsAmount,
        ...assignmentTotals(companyAmount, [assignedToHeads]),
        departments: [...departments],
    };
}

// A department plan counts only when its period is exactly the month, its basis is the company plan's and an approved version is current.
export function departmentState(input: {
    approved: boolean;
    samePeriod: boolean;
    sameBasis: boolean;
}): GapDepartmentState {
    if (!input.approved) return 'notApproved';
    if (!input.samePeriod) return 'otherPeriod';
    return input.sameBasis ? 'counted' : 'otherBasis';
}

// Two approved company plans of one month (two financial models) give one block per KPI.
export function sumByMetric<T extends { metric: string; amount: string }>(rows: readonly T[]): T[] {
    const merged = new Map<string, T>();
    for (const row of rows) {
        const seen = merged.get(row.metric);
        merged.set(
            row.metric,
            seen ? { ...seen, amount: String(Number(seen.amount) + Number(row.amount)) } : row,
        );
    }
    return [...merged.values()];
}
