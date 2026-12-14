import {
    emptyDraft,
    newRow,
    type DraftRow,
    type ScopeCriterion,
    type ScopeDraft,
    type ScopeTree,
    type ScopeValue,
} from './scopeDraft';
import { inputOf, isNumberInput } from './scopeSlices';

const ALL = 'all';

function rowOf(criterion: ScopeCriterion): DraftRow {
    const row = newRow(criterion.sliceKey, criterion.operator);
    const input = inputOf(criterion.sliceKey);
    const value = criterion.value;
    if (input === 'boolean') return { ...row, flag: value === true ? 'true' : 'false' };
    if (input === 'text') return { ...row, text: String(value) };
    if (isNumberInput(input)) {
        const scale = (n: unknown): string =>
            String(input === 'moneyMinor' ? Number(n) / 100 : Number(n));
        if (criterion.operator !== 'between') return { ...row, from: scale(value) };
        const range = value as { start: unknown; end: unknown };
        return { ...row, from: scale(range.start), to: scale(range.end) };
    }
    const ids = Array.isArray(value) ? value : [value];
    return { ...row, values: ids.map(id => ({ id: String(id), label: String(id) })) };
}

// The inverse of toTree: exclusions apply wherever they sit, so they are gathered in one list.
export function fromTree(tree: ScopeTree): ScopeDraft {
    const everything = [tree, ...tree.groups];
    const exclusions = everything.flatMap(n => n.criteria.filter(c => c.exclude)).map(rowOf);
    const included = (criteria: ScopeCriterion[]): DraftRow[] =>
        criteria.filter(c => !c.exclude && c.sliceKey !== ALL).map(rowOf);
    const hasAll = everything.some(n => n.criteria.some(c => c.sliceKey === ALL));
    const rows = included(tree.criteria);
    const groups = tree.groups
        .map(g => ({ operator: g.operator, rows: included(g.criteria) }))
        .filter(g => g.rows.length > 0);
    if (hasAll && (tree.operator === 'OR' || (!rows.length && !groups.length))) {
        return { ...emptyDraft(), coverage: ALL, exclusions };
    }
    return { coverage: 'conditions', operator: tree.operator, rows, groups, exclusions };
}

const allRows = (draft: ScopeDraft): DraftRow[] => [
    ...draft.rows,
    ...draft.groups.flatMap(g => g.rows),
    ...draft.exclusions,
];

export function storedIds(draft: ScopeDraft): Map<string, string[]> {
    const ids = new Map<string, Set<string>>();
    for (const row of allRows(draft)) {
        if (!row.values.length) continue;
        const set = ids.get(row.sliceKey) ?? new Set<string>();
        for (const value of row.values) set.add(value.id);
        ids.set(row.sliceKey, set);
    }
    return new Map([...ids].map(([key, set]) => [key, [...set]]));
}

export function withLabels(draft: ScopeDraft, labels: Map<string, ScopeValue[]>): ScopeDraft {
    const named = (row: DraftRow): DraftRow => {
        const names = new Map(labels.get(row.sliceKey)?.map(v => [v.id, v.label]));
        return {
            ...row,
            values: row.values.map(v => ({ id: v.id, label: names.get(v.id) || v.label })),
        };
    };
    return {
        ...draft,
        rows: draft.rows.map(named),
        groups: draft.groups.map(g => ({ ...g, rows: g.rows.map(named) })),
        exclusions: draft.exclusions.map(named),
    };
}
