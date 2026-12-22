import type { OverlapEntry, OverlapMode } from './rebate-overlap-policy';

export type OverlapDocumentKind = 'agreement' | 'program';

// A document frozen into the approval; `stamp` changes with its period, scale, limit and version, so a changed document is not covered.
export interface OverlapItem {
    kind: OverlapDocumentKind;
    uuid: string;
    number: string;
    version: number;
    currency: string;
    periodFrom: string;
    periodTo: string;
    stamp: string;
    maxAmount: number | null;
    maxRatePercent: number | null;
}

// What a settlement or a slice keeps so that its amount can be reproduced.
export interface OverlapTrace {
    approvalUuid: string;
    approvalNumber: string;
    mode: OverlapMode;
    capPercent: number | null;
    capAmount: number | null;
    entries: OverlapEntry[];
}

export type OverlapErrorCode =
    | 'NOT_FOUND'
    | 'NO_OVERLAP'
    | 'POLICY_INVALID'
    | 'ALREADY_REQUESTED'
    | 'NO_ERP_ID'
    | 'OVERLAP_FORBIDDEN'
    | 'RECIPIENT_REQUIRED'
    | 'APPROVAL_UNAVAILABLE';

export class RebateOverlapError extends Error {
    constructor(readonly code: OverlapErrorCode) {
        super(code);
    }
}
