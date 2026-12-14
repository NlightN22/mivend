import type { DraftRow, ScopeDraft } from './scopeDraft';

export interface ConditionLine {
    // How the line joins the ones above it; empty for the first.
    join: '' | 'and' | 'or' | 'except';
    // Empty: the whole subject.
    sliceKey: string;
    operator: string;
    value: string;
    flag: DraftRow['flag'];
}

const lineOf = (row: DraftRow, join: ConditionLine['join']): ConditionLine => ({
    join,
    sliceKey: row.sliceKey,
    operator: row.operator,
    value: row.values.length
        ? row.values.map(v => v.label).join(', ')
        : row.text || [row.from, row.to].filter(Boolean).join(' - '),
    flag: row.flag,
});

const joinOf = (operator: 'AND' | 'OR'): 'and' | 'or' => (operator === 'AND' ? 'and' : 'or');

// A saved scope as flat lines; a group is told apart by the joining word of its own rows.
export function conditionLines(draft: ScopeDraft): ConditionLine[] {
    const lines: ConditionLine[] = [];
    const first = (join: 'and' | 'or'): ConditionLine['join'] => (lines.length ? join : '');
    if (draft.coverage === 'all') {
        lines.push({ join: '', sliceKey: '', operator: '', value: '', flag: '' });
    }
    for (const row of draft.rows) lines.push(lineOf(row, first(joinOf(draft.operator))));
    for (const group of draft.groups) {
        group.rows.forEach((row, i) =>
            lines.push(lineOf(row, first(joinOf(i ? group.operator : draft.operator)))),
        );
    }
    for (const row of draft.exclusions) lines.push(lineOf(row, 'except'));
    return lines;
}
