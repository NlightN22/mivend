import type { PlanBasis, PlanLineKind, PlanVersionStatus } from './types';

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
    departmentErpId: string;
    departmentName: string | null;
    ownerAdministratorId: string;
    ownerName: string | null;
    parentPlanId: string | null;
    effectiveVersionId: string | null;
    latestVersion: SalesPlanVersionDto;
    canEdit: boolean;
    canEditLines: boolean;
    createdAt: Date;
}

export interface SalesPlanLineDto {
    id: string;
    parentLineId: string | null;
    kind: PlanLineKind;
    subjectId: string;
    subjectName: string | null;
    metric: string;
    targetAmount: number;
    proposalAmount: number | null;
    amount: number;
    allocated: number;
    remainder: number;
    editable: boolean;
    proposable: boolean;
    canAddChildren: boolean;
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
