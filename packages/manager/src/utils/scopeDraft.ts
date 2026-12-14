import { inputOf, isNumberInput, SIMPLE_SLICES, type ScopeSubject } from './scopeSlices';

export interface ScopeValue {
    id: string;
    label: string;
}

export interface DraftRow {
    sliceKey: string;
    operator: string;
    values: ScopeValue[];
    text: string;
    from: string;
    to: string;
    flag: '' | 'true' | 'false';
}

export interface DraftGroup {
    operator: 'AND' | 'OR';
    rows: DraftRow[];
}

export interface ScopeDraft {
    // Nothing is chosen for a new scope: "everything" is only ever an explicit choice.
    coverage: '' | 'all' | 'conditions';
    operator: 'AND' | 'OR';
    rows: DraftRow[];
    groups: DraftGroup[];
    exclusions: DraftRow[];
}

export interface ScopeCriterion {
    sliceKey: string;
    operator: string;
    value: unknown;
    exclude: boolean;
}

export interface ScopeTree {
    operator: 'AND' | 'OR';
    criteria: ScopeCriterion[];
    groups: ScopeTree[];
}

export type DraftIssue = 'coverage' | 'empty' | 'incomplete';

export const MAX_CRITERIA = 30;

export const emptyDraft = (): ScopeDraft => ({
    coverage: '',
    operator: 'AND',
    rows: [],
    groups: [],
    exclusions: [],
});

export const newRow = (sliceKey: string, operator: string): DraftRow => ({
    sliceKey,
    operator,
    values: [],
    text: '',
    from: '',
    to: '',
    flag: '',
});

const parseNumber = (text: string): number | null => {
    const clean = text.replace(/\s/g, '').replace(',', '.');
    if (!clean) return null;
    const value = Number(clean);
    return Number.isFinite(value) ? value : null;
};

// The server value of a row, or null while the row is unfinished.
export function rowValue(row: DraftRow): unknown {
    const input = inputOf(row.sliceKey);
    if (input === 'boolean') return row.flag ? row.flag === 'true' : null;
    if (input === 'text') return row.text.trim() || null;
    if (isNumberInput(input)) {
        const scale = (n: number): number => (input === 'moneyMinor' ? Math.round(n * 100) : n);
        const from = parseNumber(row.from);
        if (row.operator !== 'between') return from === null ? null : scale(from);
        const to = parseNumber(row.to);
        if (from === null || to === null || from > to) return null;
        return { start: scale(from), end: scale(to) };
    }
    return row.values.length ? row.values.map(v => v.id) : null;
}

const includedRows = (draft: ScopeDraft): DraftRow[] =>
    draft.coverage === 'conditions' ? [...draft.rows, ...draft.groups.flatMap(g => g.rows)] : [];

export function draftIssue(draft: ScopeDraft): DraftIssue | null {
    if (!draft.coverage) return 'coverage';
    const included = includedRows(draft);
    if (draft.coverage === 'conditions' && included.length === 0) return 'empty';
    return [...included, ...draft.exclusions].some(row => rowValue(row) === null)
        ? 'incomplete'
        : null;
}

const criterion = (row: DraftRow, exclude: boolean): ScopeCriterion => ({
    sliceKey: row.sliceKey,
    operator: row.operator,
    value: rowValue(row),
    exclude,
});

export function toTree(draft: ScopeDraft): ScopeTree | null {
    if (draftIssue(draft)) return null;
    const excluded = draft.exclusions.map(row => criterion(row, true));
    if (draft.coverage === 'all') {
        const everything = { sliceKey: 'all', operator: 'all', value: null, exclude: false };
        return { operator: 'AND', criteria: [everything, ...excluded], groups: [] };
    }
    return {
        operator: draft.operator,
        criteria: [...draft.rows.map(row => criterion(row, false)), ...excluded],
        groups: draft.groups
            .filter(g => g.rows.length > 0)
            .map(g => ({
                operator: g.operator,
                criteria: g.rows.map(row => criterion(row, false)),
                groups: [],
            })),
    };
}

// The simple view shows one "in list" field per common slice; anything else needs the advanced view.
export function fitsSimple(draft: ScopeDraft, subject: ScopeSubject): boolean {
    const simple = SIMPLE_SLICES[subject];
    const plain = (rows: DraftRow[]): boolean =>
        new Set(rows.map(r => r.sliceKey)).size === rows.length &&
        rows.every(r => r.operator === 'in' && simple.includes(r.sliceKey));
    return (
        simple.length > 0 &&
        draft.operator === 'AND' &&
        draft.groups.length === 0 &&
        plain(draft.rows) &&
        plain(draft.exclusions)
    );
}

// Sets one simple field: no values removes its row.
export function withSimpleValues(
    rows: DraftRow[],
    sliceKey: string,
    values: ScopeValue[],
): DraftRow[] {
    if (values.length === 0) return rows.filter(r => r.sliceKey !== sliceKey);
    const next = { ...newRow(sliceKey, 'in'), values };
    return rows.some(r => r.sliceKey === sliceKey)
        ? rows.map(r => (r.sliceKey === sliceKey ? next : r))
        : [...rows, next];
}
