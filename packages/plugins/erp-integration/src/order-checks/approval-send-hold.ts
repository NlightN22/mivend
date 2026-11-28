export const APPROVAL_SKIP_REASON = 'waiting for an external approval or a manager decision';

// Plain string: the field belongs to the external approvals plugin; this is the belt behind the reservation gate.
export function approvalBlocksExport(approvalState: string | null | undefined): boolean {
    return approvalState === 'AWAITING_APPROVAL' || approvalState === 'NEEDS_MANAGER_DECISION';
}
