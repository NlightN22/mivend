import { RebateAgreementStatus } from './entities/rebate-agreement.entity';

const TRANSITIONS: Record<RebateAgreementStatus, RebateAgreementStatus[]> = {
    draft: ['checking'],
    checking: ['draft', 'approval'],
    approval: ['draft', 'active'],
    active: ['suspended', 'ended'],
    suspended: ['active', 'ended'],
    ended: [],
};

export function canTransition(from: RebateAgreementStatus, to: RebateAgreementStatus): boolean {
    return TRANSITIONS[from].includes(to);
}

// Only a draft may change its terms; any other change is a new version with a new approval.
export function isEditable(status: RebateAgreementStatus): boolean {
    return status === 'draft';
}
