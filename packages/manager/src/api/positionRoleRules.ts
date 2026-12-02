import { adminApi } from './client';
import {
    DeletePositionRoleRuleDocument,
    PositionRoleProposalDocument,
    PositionRoleRulesDocument,
    PositionRoleSuggestionForNameDocument,
    SetPositionRoleRuleDocument,
    type PositionRoleProposalQuery,
    type PositionRoleRuleInput,
    type PositionRoleRulesQuery,
    type PositionRoleSuggestionFieldsFragment,
} from './generated/graphql';

export type PositionRoleRuleRow = PositionRoleRulesQuery['positionRoleRules'][number];
export type PositionRoleProposal = PositionRoleProposalQuery['positionRoleProposal'];
export type PositionRoleSuggestion = PositionRoleSuggestionFieldsFragment;

// Rules are few (exact rows and keywords typed by staff) and edited as a whole: no server pagination.
export async function fetchPositionRoleRules(): Promise<PositionRoleRuleRow[]> {
    return (await adminApi(PositionRoleRulesDocument)).positionRoleRules;
}

export async function fetchPositionRoleProposal(): Promise<PositionRoleProposal> {
    return (await adminApi(PositionRoleProposalDocument)).positionRoleProposal;
}

export async function fetchSuggestionForName(name: string): Promise<PositionRoleSuggestion> {
    return (await adminApi(PositionRoleSuggestionForNameDocument, { name }))
        .positionRoleSuggestionForName;
}

export async function setPositionRoleRule(input: PositionRoleRuleInput): Promise<void> {
    await adminApi(SetPositionRoleRuleDocument, { input });
}

export async function deletePositionRoleRule(id: string): Promise<void> {
    await adminApi(DeletePositionRoleRuleDocument, { id });
}
