import { tr } from './lazyLabels';
import type { PositionRoleSuggestion } from '../api/positionRoleRules';

export function isSuggested(
    suggestion: PositionRoleSuggestion | null | undefined,
): suggestion is PositionRoleSuggestion & { roleCode: string } {
    return suggestion?.status === 'suggested' && !!suggestion.roleCode;
}

// Says which rule produced the suggestion, or that several rules match (never a silent pick).
export function suggestionReason(suggestion: PositionRoleSuggestion | null | undefined): string {
    if (!suggestion || suggestion.status === 'none') return '';
    if (suggestion.status === 'ambiguous') {
        const rules = suggestion.rules.map(r => r.keyword ?? '').join(', ');
        return tr('positionRoles.reason.ambiguous', { rules });
    }
    const rule = suggestion.rules[0];
    if (rule?.kind === 'position') {
        return tr('positionRoles.reason.position', { name: suggestion.positionName ?? '' });
    }
    return tr('positionRoles.reason.keyword', { keyword: rule?.keyword ?? '' });
}

// Empty when the user's role matches the suggestion or there is no unambiguous suggestion.
export function roleMismatchText(
    roleCodes: readonly string[],
    suggestion: PositionRoleSuggestion | null | undefined,
    roleName: (code: string) => string,
): string {
    if (!isSuggested(suggestion) || roleCodes.includes(suggestion.roleCode)) return '';
    return tr('positionRoles.mismatch', { role: roleName(suggestion.roleCode) });
}
