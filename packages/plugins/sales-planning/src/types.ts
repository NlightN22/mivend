import type { ProductRuleRow } from 'shared';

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

// The depth of the planning tree: a company or distribution line is a leaf of its own kind of plan; a department splits into departments and heads, a head into managers, a manager into partners; every line is per KPI.
export const LINE_KINDS = [
    'company',
    'distribution',
    'department',
    'head',
    'manager',
    'partner',
] as const;
export type PlanLineKind = (typeof LINE_KINDS)[number];

// What a slice set holds: the entity ids of one master. Product groups and customer groups are our own ids (the analytics
// service expands them), brands, organizations and price types are the ERP ids.
export const SLICE_DIMENSIONS = [
    'brand',
    'productGroup',
    'customerGroup',
    'priceType',
    'organization',
    'product',
] as const;
export type SliceDimension = (typeof SLICE_DIMENSIONS)[number];
// `product` sets are product rules (docs/product-selection.md); every other dimension is a dated member list.
export type MemberDimension = Exclude<SliceDimension, 'product'>;

export const SLICE_SET_STATES = ['draft', 'approved'] as const;
export type SliceSetState = (typeof SLICE_SET_STATES)[number];
export const SLICE_SET_APPROVAL_STATUSES = [
    'pending',
    'approved',
    'rejected',
    'returned',
    'stale',
] as const;
export type SliceSetApprovalStatus = (typeof SLICE_SET_APPROVAL_STATUSES)[number];

export const PLAN_CANCELLATION_STATUSES = [
    'pending',
    'approved',
    'rejected',
    'returned',
    'stale',
] as const;
export type PlanCancellationStatus = (typeof PLAN_CANCELLATION_STATUSES)[number];
export const MAX_CANCELLATION_REASON = 2_000;

export type DecisionOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

// A rule of a product set as the plan froze it; validTo is the first day it no longer applies.
export interface FrozenRule extends ProductRuleRow {
    uuid: string;
}

// A slice set as the plan froze it, once per set: member runs of months, or for a product set the rules valid in the period.
export interface FrozenSet {
    dimension: SliceDimension;
    name: string;
    runs: Array<{ from: string; to: string; members: string[] }>;
    rules?: FrozenRule[];
}

// What a count KPI counts; the threshold (minor units, null = any positive net shipment) is a filter of the fact.
export interface KpiCountParams {
    countingUnit: 'partner' | 'delivery-point';
    window: 'calendarMonth';
    thresholdAmount: number | null;
}

// The KPI definition frozen into the version, so a later edit of the KPI or its sets never changes the plan or its fact.
// A filter names a set by code; the members live in snapshot.sets.
export interface FrozenKpi {
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    definitionVersion: number;
    filters: Array<{ setCode: string }>;
    // Count KPIs only.
    count?: KpiCountParams;
}

// A territory plan freezes the composition it was built from; the assignee is an ERP id, the members are partner uuids.
export interface PlanTerritorySnapshot {
    id: string;
    name: string;
    channel: string;
}

export interface PlanAssigneeSnapshot {
    administratorId: string;
    erpId: string | null;
}

// The model and policy a plan was composed under, and the KPI definition versions it froze.
export interface PlanCompositionSnapshot {
    modelUuid: string | null;
    policy: string;
    kpiVersions: Record<string, number>;
}

export interface PlanSnapshot {
    method: 'manual' | 'proportional';
    filters: Record<string, unknown>;
    baseline: Record<string, unknown> | null;
    kpis: Record<string, FrozenKpi>;
    sets: Record<string, FrozenSet>;
    territory?: PlanTerritorySnapshot;
    // Null: no assignee on the composition day, the plan carries the NO_ASSIGNEE warning.
    head?: PlanAssigneeSnapshot;
    assignee?: PlanAssigneeSnapshot | null;
    members?: string[];
    composedOn?: string;
    composition?: PlanCompositionSnapshot;
}

export const OPEN_VERSION_STATUSES: readonly PlanVersionStatus[] = ['draft', 'submitted'];

export function planVersionNumber(planNumber: string, versionNumber: number): string {
    return `${planNumber}-${String(versionNumber).padStart(2, '0')}`;
}

// A plan tree larger than this is a defect to fix, not a partial read.
export const PLAN_LINE_CEILING = 20_000;

// A part is the unit one person submits for approval: the line they answer for and everything below it.
export const PART_KINDS = ['company', 'department', 'head', 'manager', 'distribution'] as const;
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
    return `${planVersionNumber(planNumber, versionNumber)}-${String(ordinal).padStart(2, '0')}`;
}
