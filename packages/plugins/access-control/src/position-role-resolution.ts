export type PositionRoleRuleKind = 'position' | 'keyword';

export interface PositionRoleRule {
    id: string;
    kind: PositionRoleRuleKind;
    positionErpId: string | null;
    keyword: string | null;
    roleCode: string;
    priority: number;
}

export type PositionRoleResolution =
    | { status: 'suggested'; roleCode: string; rules: [PositionRoleRule] }
    | { status: 'ambiguous'; roleCode: null; rules: PositionRoleRule[] }
    | { status: 'none'; roleCode: null; rules: [] };

export function normalizeKeyword(raw: string): string {
    const keyword = raw.trim().toLowerCase();
    if (!keyword) throw new Error('error.position-role-keyword-empty');
    return keyword;
}

export function matchingKeywordRules(
    positionName: string | null,
    rules: readonly PositionRoleRule[],
): PositionRoleRule[] {
    if (!positionName) return [];
    const name = positionName.toLowerCase();
    return rules.filter(r => r.kind === 'keyword' && r.keyword && name.includes(r.keyword));
}

// Exact row first; else the lowest-priority keyword rules; equal priority with different roles is ambiguous.
export function resolvePositionRole(
    positionErpId: string | null,
    positionName: string | null,
    rules: readonly PositionRoleRule[],
): PositionRoleResolution {
    const exact = positionErpId
        ? rules.find(r => r.kind === 'position' && r.positionErpId === positionErpId)
        : undefined;
    if (exact) return { status: 'suggested', roleCode: exact.roleCode, rules: [exact] };
    const matched = matchingKeywordRules(positionName, rules);
    if (matched.length === 0) return { status: 'none', roleCode: null, rules: [] };
    const best = Math.min(...matched.map(r => r.priority));
    const top = matched.filter(r => r.priority === best);
    if (new Set(top.map(r => r.roleCode)).size > 1) {
        return { status: 'ambiguous', roleCode: null, rules: top };
    }
    return { status: 'suggested', roleCode: top[0].roleCode, rules: [top[0]] };
}
