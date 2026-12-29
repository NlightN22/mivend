export const MANAGER_SUBJECT_TYPE = 'manager';

export const MANAGER_STAGES = {
    extendCreditTerm: 'extend-credit-term',
    adjustPrice: 'adjust-price',
    addLine: 'add-line',
    fileSpecialTerms: 'file-special-terms',
    fileSignedCommitment: 'file-signed-commitment',
    activateRebateAgreement: 'activate-rebate-agreement',
} as const;

// An action a manager is requesting right now; `params` are the action's own inputs.
export interface ManagerActionSubject<P extends object = Record<string, never>> {
    roleCodes: string[];
    branchId: string | null;
    params: P;
}
