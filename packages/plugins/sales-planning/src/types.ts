export const PLAN_VERSION_STATUSES = [
    'draft',
    'submitted',
    'approved',
    'returned',
    'rejected',
    'cancelled',
    'superseded',
] as const;
export type PlanVersionStatus = (typeof PLAN_VERSION_STATUSES)[number];

export const PLAN_BASES = ['orders', 'sales'] as const;
export type PlanBasis = (typeof PLAN_BASES)[number];

// The depth of the planning tree: a department splits into departments and heads, a head into managers, a manager into customers.
export const LINE_KINDS = ['department', 'head', 'manager', 'customer', 'brand'] as const;
export type PlanLineKind = (typeof LINE_KINDS)[number];

export type DecisionOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface PlanSnapshot {
    method: 'manual' | 'proportional';
    filters: Record<string, unknown>;
    baseline: Record<string, unknown> | null;
    metricDefinitions: Record<string, number>;
}

export const OPEN_VERSION_STATUSES: readonly PlanVersionStatus[] = ['draft', 'submitted'];

export function planVersionNumber(planNumber: string, versionNumber: number): string {
    return `${planNumber}-${String(versionNumber).padStart(2, '0')}`;
}

// A plan tree larger than this is a defect to fix, not a partial read.
export const PLAN_LINE_CEILING = 20_000;
