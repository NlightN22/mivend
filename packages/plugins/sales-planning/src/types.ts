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

// The depth of the planning tree: a department splits into departments and heads, a head into managers, a manager into customers; every line is per KPI.
export const LINE_KINDS = ['department', 'head', 'manager', 'customer'] as const;
export type PlanLineKind = (typeof LINE_KINDS)[number];

// What a slice set holds: the entity ids of one master. Product groups and customer groups are our own ids (the analytics
// service expands them), brands, organizations and price types are the ERP ids.
export const SLICE_DIMENSIONS = [
    'brand',
    'productGroup',
    'customerGroup',
    'priceType',
    'organization',
] as const;
export type SliceDimension = (typeof SLICE_DIMENSIONS)[number];

export type DecisionOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

// The slice sets of a KPI as they stood when the plan was created: the members valid in each month of the plan period.
export interface FrozenKpiFilter {
    dimension: SliceDimension;
    setCode: string;
    setName: string;
    months: Array<{ month: string; members: string[] }>;
}

// The KPI definition frozen into the version, so a later edit of the KPI or its sets never changes the plan or its fact.
export interface FrozenKpi {
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    definitionVersion: number;
    filters: FrozenKpiFilter[];
}

export interface PlanSnapshot {
    method: 'manual' | 'proportional';
    filters: Record<string, unknown>;
    baseline: Record<string, unknown> | null;
    kpis: Record<string, FrozenKpi>;
}

export const OPEN_VERSION_STATUSES: readonly PlanVersionStatus[] = ['draft', 'submitted'];

export function planVersionNumber(planNumber: string, versionNumber: number): string {
    return `${planNumber}-${String(versionNumber).padStart(2, '0')}`;
}

// A plan tree larger than this is a defect to fix, not a partial read.
export const PLAN_LINE_CEILING = 20_000;

// A part is the unit one person submits for approval: the line they answer for and everything below it.
export const PART_KINDS = ['department', 'head', 'manager'] as const;
export type PlanPartKind = (typeof PART_KINDS)[number];

// A part has no row (implicit draft) until it is submitted for the first time.
export const PART_STATUSES = [
    'draft',
    'submitted',
    'approved',
    'returned',
    'rejected',
    'cancelled',
    'superseded',
] as const;
export type PlanPartStatus = (typeof PART_STATUSES)[number];

export function planPartNumber(planNumber: string, versionNumber: number, ordinal: number): string {
    return `${planVersionNumber(planNumber, versionNumber)}-${ordinal}`;
}
