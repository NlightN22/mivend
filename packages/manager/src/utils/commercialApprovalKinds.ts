// Approval type codes of the contract that carry commercial concessions; message keys use dashes (dots are path separators).
export const COMMERCIAL_APPROVAL_KINDS = [
    'discount.grant',
    'price.below-floor',
    'rebate.agreement',
    'rebate.program',
    'rebate.participation',
    'rebate.settlement',
] as const;

export const approvalKindKey = (code: string): string => code.replace(/\./g, '-');
