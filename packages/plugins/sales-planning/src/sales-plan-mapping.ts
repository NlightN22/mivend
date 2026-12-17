import type { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { SalesPlanDto, SalesPlanVersionDto } from './sales-plan-api.types';
import { OPEN_VERSION_STATUSES, planVersionNumber, type PlanSnapshot } from './types';

const asDate = (day: string | Date): Date =>
    day instanceof Date ? day : new Date(`${day}T00:00:00.000Z`);

// The justification is shown to readers of the whole plan only; a person with a line of the own never reads it.
export function toVersionDto(
    plan: SalesPlan,
    version: SalesPlanVersion,
    withJustification: boolean,
): SalesPlanVersionDto {
    return {
        id: String(version.id),
        planId: String(version.planId),
        versionNumber: version.versionNumber,
        number: planVersionNumber(plan.number, version.versionNumber),
        status: version.status,
        basis: version.basis,
        justification: withJustification ? version.justification : null,
        submittedAt: version.submittedAt,
        decidedAt: version.decidedAt,
        createdAt: version.createdAt,
    };
}

// The composition is frozen in the snapshot; a person without an assignee is a warning, never a silent gap.
export function planWarnings(snapshot: PlanSnapshot | null): string[] {
    if (!snapshot?.territory) return [];
    if (snapshot.head && !snapshot.head.erpId) return ['HEAD_WITHOUT_ERP_ID'];
    if (!snapshot.assignee) return ['NO_ASSIGNEE'];
    return snapshot.assignee.erpId ? [] : ['ASSIGNEE_WITHOUT_ERP_ID'];
}

export interface PlanModelSummary {
    name: string;
    kindCode: string;
    granularity: string;
    compositionPolicy: string;
}

export function toPlanDto(
    plan: SalesPlan,
    latest: SalesPlanVersion,
    departments: ReadonlyMap<string, string>,
    owners: ReadonlyMap<string, string>,
    // wholeRead: the caller reads the whole plan, so the owner and the justification are shown.
    may: { whole: boolean; lines: boolean; wholeRead: boolean; cancellationPending: boolean },
    model: PlanModelSummary | null = null,
): SalesPlanDto {
    return {
        id: String(plan.id),
        uuid: plan.uuid,
        number: plan.number,
        periodStart: asDate(plan.periodStart),
        periodEnd: asDate(plan.periodEnd),
        departmentErpId: plan.departmentErpId,
        departmentName:
            plan.departmentErpId === null ? null : (departments.get(plan.departmentErpId) ?? null),
        ownerAdministratorId: may.wholeRead ? plan.ownerAdministratorId : null,
        ownerName: may.wholeRead ? (owners.get(plan.ownerAdministratorId) ?? null) : null,
        parentPlanId: plan.parentPlanId === null ? null : String(plan.parentPlanId),
        modelId: plan.modelId === null ? null : String(plan.modelId),
        modelName: model?.name ?? null,
        modelKindCode: model?.kindCode ?? null,
        modelGranularity: model?.granularity ?? null,
        compositionPolicy: latest.snapshot?.composition?.policy ?? model?.compositionPolicy ?? null,
        territoryId: plan.territoryId === null ? null : String(plan.territoryId),
        territoryName: latest.snapshot?.territory?.name ?? null,
        territoryChannelName: latest.snapshot?.territory?.channel ?? null,
        warnings: planWarnings(latest.snapshot),
        effectiveVersionId:
            plan.effectiveVersionId === null ? null : String(plan.effectiveVersionId),
        latestVersion: toVersionDto(plan, latest, may.wholeRead),
        canEdit: may.whole && latest.status === 'draft',
        canEditLines: may.lines && latest.status === 'draft',
        canRevise:
            may.whole && !may.cancellationPending && !OPEN_VERSION_STATUSES.includes(latest.status),
        createdAt: plan.createdAt,
    };
}
