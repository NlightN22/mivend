import type { AllocationMethod } from './allocation-rules';
import type { PlanBasis } from './types';

export interface AllocationRequest {
    versionId: number;
    parentLineId: number;
    method: AllocationMethod;
    reserveAmount: number;
    // weights: relative figures; manual: the amounts typed (minor units). A child left out counts zero.
    figures: ReadonlyArray<{ lineId: string; value: number }>;
    historyBasis: PlanBasis | null;
    historyFrom: string | null;
    historyTo: string | null;
}

export interface AllocationRowDto {
    lineId: string;
    subjectId: string;
    subjectName: string | null;
    currentAmount: number;
    // The base figure the share comes from (history fact, weight); null for even and manual.
    figure: number | null;
    proposedAmount: number;
}

export interface AllocationPreviewDto {
    parentLineId: string;
    metric: string;
    method: AllocationMethod;
    amount: number;
    reserveAmount: number;
    reserveAllowed: boolean;
    remainder: number;
    historyBasis: PlanBasis | null;
    historyFrom: string | null;
    historyTo: string | null;
    rows: AllocationRowDto[];
}
