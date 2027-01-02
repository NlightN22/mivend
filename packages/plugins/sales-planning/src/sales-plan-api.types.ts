import type {
    PlanBasis,
    PlanCancellationStatus,
    PlanLineKind,
    PlanPartKind,
    PlanPartStatus,
    PlanVersionStatus,
} from './types';

export interface SalesPlanVersionDto {
    id: string;
    planId: string;
    versionNumber: number;
    number: string;
    status: PlanVersionStatus;
    basis: PlanBasis;
    justification: string | null;
    submittedAt: Date | null;
    decidedAt: Date | null;
    createdAt: Date;
}

export interface SalesPlanDto {
    id: string;
    uuid: string;
    number: string;
    periodStart: Date;
    periodEnd: Date;
    departmentErpId: string | null;
    departmentName: string | null;
    ownerAdministratorId: string | null;
    ownerName: string | null;
    parentPlanId: string | null;
    modelId: string | null;
    modelName: string | null;
    modelKindCode: string | null;
    modelGranularity: string | null;
    compositionPolicy: string | null;
    territoryId: string | null;
    territoryName: string | null;
    territoryChannelName: string | null;
    warnings: string[];
    effectiveVersionId: string | null;
    latestVersion: SalesPlanVersionDto;
    canEdit: boolean;
    canEditLines: boolean;
    canRevise: boolean;
    createdAt: Date;
}

export interface SalesPlanLineDto {
    id: string;
    parentLineId: string | null;
    kind: PlanLineKind;
    subjectId: string;
    subjectName: string | null;
    territoryId: string | null;
    brandErpId: string | null;
    metric: string;
    targetAmount: number;
    proposalAmount: number | null;
    amount: number;
    allocated: number;
    reserve: number;
    canAllocate: boolean;
    remainder: number;
    editable: boolean;
    proposable: boolean;
    canAddChildren: boolean;
    totalBase: number | null;
}

export interface SalesPlanListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    status?: PlanVersionStatus | null;
    filter?: Record<string, unknown> | null;
    sort?: Partial<Record<string, 'ASC' | 'DESC'>> | null;
}

export interface SalesPlanListPage {
    items: SalesPlanDto[];
    totalItems: number;
}

export interface SalesPlanPartDto {
    id: string | null;
    uuid: string | null;
    number: string | null;
    versionId: string;
    anchorLineId: string;
    kind: PlanPartKind;
    anchorSubjectId: string;
    anchorName: string | null;
    metric: string;
    topLevel: boolean;
    revision: number;
    status: PlanPartStatus;
    submittedAt: Date | null;
    decidedAt: Date | null;
    returnComment: string | null;
    canSubmit: boolean;
    blockedReason: string | null;
}

export interface SalesPlanCancellationDto {
    id: string;
    number: string;
    versionId: string;
    status: PlanCancellationStatus;
    reason: string | null;
    comment: string | null;
    auto: boolean;
    createdAt: Date;
    decidedAt: Date | null;
}

export interface SalesPlanCancellationStateDto {
    canCancel: boolean;
    blockedReason: string | null;
    periodEnded: boolean;
    cancellation: SalesPlanCancellationDto | null;
}
