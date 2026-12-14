import type { RebateGoodsCondition } from './rebate-turnover-filter';

// The saved scopes of a document as an approver reads them: ERP ids for goods, names for everything else.
export interface RebateRuleCriterion {
    sliceKey: string;
    operator: string;
    values: string[];
    exclude: boolean;
}

export interface RebateRuleGroup {
    match: 'all' | 'any';
    criteria: RebateRuleCriterion[];
}

export interface RebateParticipantRules extends RebateRuleGroup {
    groups: RebateRuleGroup[];
}

export interface RebateScopeDescription {
    goods: { include: RebateGoodsCondition[]; exclude: RebateGoodsCondition[] } | null;
    // count is null when the matching counterparties cannot be computed.
    counterparties: { id: string; version: number; count: number | null } | null;
    participants: RebateParticipantRules | null;
}

export const NO_SCOPE_DESCRIPTION: RebateScopeDescription = {
    goods: null,
    counterparties: null,
    participants: null,
};
