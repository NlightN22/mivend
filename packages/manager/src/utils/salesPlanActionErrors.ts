export const ACTION_ERRORS: Record<string, string> = {
    TOO_MANY_RANGE_CHANGES: 'salesPlans.rangeChanges.tooMany',
    RANGE_CHANGES_NOT_ACKNOWLEDGED: 'salesPlans.rangeChanges.notAcknowledged',
    COMPOSITION_CHANGED: 'salesPlans.composition.changed',
    COMPOSITION_LOCKED: 'salesPlans.composition.locked',
    PLAN_UNRECONCILED: 'salesAllocation.blocked.message',
    PLAN_COMPANY_NO_TOTALS: 'salesKpis.companyNoTotals',
    DISTRIBUTION_PLAN_NO_ORGANIZATION: 'salesKpis.distributionNoOrganization',
    DISTRIBUTION_PLAN_SINGLE_KPI: 'salesKpis.distributionSingleKpi',
    DISTRIBUTION_PLAN_TOTAL_TOO_LARGE: 'salesKpis.distributionTooLarge',
    PLAN_REVISE_CANCELLATION_PENDING: 'salesPlans.cancellation.reviseBlocked',
    PART_CHILDREN_NOT_APPROVED: 'salesPlans.parts.blocked.CHILDREN_NOT_APPROVED',
    PART_EMPTY: 'salesPlans.parts.blocked.EMPTY',
    PART_NO_TOTAL: 'salesPlans.parts.blocked.NO_TOTAL',
    PART_KPI_NOT_APPROVABLE: 'salesPlans.parts.blocked.KPI_NOT_APPROVABLE',
    PLAN_KPI_NOT_APPROVABLE: 'salesPlans.parts.blocked.KPI_NOT_APPROVABLE',
};

// Refusals of a part submit: shown next to the parts, where the person pressed the button.
export const PART_ACTION_ERRORS: ReadonlySet<string> = new Set([
    'PLAN_UNRECONCILED',
    'PART_CHILDREN_NOT_APPROVED',
    'PART_EMPTY',
    'PART_NO_TOTAL',
]);
