import { describe, expect, it } from 'vitest';

import { diffLines, type DiffLine } from '../../sales-plan-diff';

const line = (
    id: number,
    parentLineId: number | null,
    kind: DiffLine['kind'],
    subjectId: string,
    amount: number,
): DiffLine => ({
    id,
    parentLineId,
    kind,
    subjectId,
    metric: 'turnover',
    amount,
});

describe('diffLines', () => {
    it('matches lines across revisions by path and reports changed, added and removed ones', () => {
        const before = [
            line(1, null, 'department', 'dep', 100),
            line(2, 1, 'manager', 'mgr-1', 60),
            line(3, 1, 'manager', 'mgr-2', 40),
        ];
        const after = [
            line(11, null, 'department', 'dep', 120),
            line(12, 11, 'manager', 'mgr-1', 60),
            line(14, 11, 'manager', 'mgr-3', 60),
        ];
        const rows = diffLines(before, after);
        expect(rows).toEqual([
            {
                lineId: 11,
                kind: 'department',
                subjectId: 'dep',
                metric: 'turnover',
                before: 100,
                after: 120,
            },
            {
                lineId: 14,
                kind: 'manager',
                subjectId: 'mgr-3',
                metric: 'turnover',
                before: null,
                after: 60,
            },
            {
                lineId: 3,
                kind: 'manager',
                subjectId: 'mgr-2',
                metric: 'turnover',
                before: 40,
                after: null,
            },
        ]);
    });
});
