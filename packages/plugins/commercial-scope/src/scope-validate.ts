import { sliceByKey } from './slices/slice-registry';
import type { SliceDefinition } from './slices/slice-definition';
import { ScopeError } from './scope-errors';
import {
    ALL_SLICE_KEY,
    MAX_CRITERIA,
    MAX_GROUP_DEPTH,
    MAX_GROUPS,
    type CriterionNode,
    type GroupNode,
    type SubjectType,
} from './types';

export function flattenCriteria(root: GroupNode): CriterionNode[] {
    return [...root.criteria, ...root.groups.flatMap(flattenCriteria)];
}

const groupCount = (group: GroupNode): number =>
    1 + group.groups.reduce((sum, child) => sum + groupCount(child), 0);

function groupDepth(group: GroupNode): number {
    return 1 + Math.max(0, ...group.groups.map(groupDepth));
}

function checkCriterion(
    criterion: CriterionNode,
    subject: SubjectType,
    canUse: (def: SliceDefinition) => boolean,
): void {
    if (criterion.sliceKey === ALL_SLICE_KEY) {
        if (criterion.exclude || criterion.operator !== ALL_SLICE_KEY) {
            throw new ScopeError(
                'value',
                'the "all" criterion cannot be excluded or take an operator',
            );
        }
        return;
    }
    const def = sliceByKey(criterion.sliceKey);
    if (!def || def.subject !== subject) throw new ScopeError('unknownSlice', criterion.sliceKey);
    if (!def.operators.includes(criterion.operator)) {
        throw new ScopeError('operator', `${criterion.sliceKey} ${criterion.operator}`);
    }
    if (!canUse(def)) throw new ScopeError('slicePermission', criterion.sliceKey);
    if (criterion.value === null || criterion.value === undefined) {
        throw new ScopeError('value', criterion.sliceKey);
    }
}

// An empty scope never means unlimited: at least one included criterion, `all` when everything is meant.
export function validateTree(
    root: GroupNode,
    subject: SubjectType,
    canUse: (def: SliceDefinition) => boolean,
): CriterionNode[] {
    if (groupDepth(root) > MAX_GROUP_DEPTH) throw new ScopeError('tooDeep');
    const criteria = flattenCriteria(root);
    if (criteria.length > MAX_CRITERIA || groupCount(root) > MAX_GROUPS)
        throw new ScopeError('tooMany');
    if (!criteria.some(criterion => !criterion.exclude)) throw new ScopeError('empty');
    for (const criterion of criteria) checkCriterion(criterion, subject, canUse);
    return criteria;
}
