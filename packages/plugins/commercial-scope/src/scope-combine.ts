import type { CriterionNode, CriterionResult, GroupNode } from './types';

function groupResult(
    group: GroupNode,
    resultOf: (c: CriterionNode) => CriterionResult,
): CriterionResult | null {
    const parts = [
        ...group.criteria.filter(c => !c.exclude).map(resultOf),
        ...group.groups
            .map(g => groupResult(g, resultOf))
            .filter((r): r is CriterionResult => r !== null),
    ];
    if (parts.length === 0) return null;
    const [decisive, other] =
        group.operator === 'AND'
            ? (['not_matched', 'matched'] as const)
            : (['matched', 'not_matched'] as const);
    if (parts.includes(decisive)) return decisive;
    return parts.includes('unknown') ? 'unknown' : other;
}

function excluded(
    group: GroupNode,
    resultOf: (c: CriterionNode) => CriterionResult,
): CriterionResult[] {
    return [
        ...group.criteria.filter(c => c.exclude).map(resultOf),
        ...group.groups.flatMap(g => excluded(g, resultOf)),
    ];
}

// Three-valued: unknown never turns into "applies"; an exclusion that matches ends the question.
export function combineScope(
    root: GroupNode,
    resultOf: (c: CriterionNode) => CriterionResult,
): CriterionResult {
    const cut = excluded(root, resultOf);
    if (cut.includes('matched')) return 'not_matched';
    const included = groupResult(root, resultOf) ?? 'not_matched';
    if (included === 'not_matched') return 'not_matched';
    return included === 'unknown' || cut.includes('unknown') ? 'unknown' : 'matched';
}
