import { describe, expect, it } from 'vitest';

import { emptyDraft, newRow } from '../../utils/scopeDraft';
import { conditionLines } from '../../utils/scopeSummary';

const row = (sliceKey: string, ...labels: string[]) => ({
    ...newRow(sliceKey, 'in'),
    values: labels.map(label => ({ id: label, label })),
});

describe('conditionLines', () => {
    it('lists nothing for an empty scope', () => {
        expect(conditionLines(emptyDraft())).toEqual([]);
    });

    it('joins rows, groups and exclusions the way the scope reads', () => {
        const lines = conditionLines({
            coverage: 'conditions',
            operator: 'AND',
            rows: [row('product.brand', 'A', 'B')],
            groups: [{ operator: 'OR', rows: [row('product.category', 'C'), row('x', 'D')] }],
            exclusions: [row('product.member', 'E')],
        });
        expect(lines.map(l => [l.join, l.value])).toEqual([
            ['', 'A, B'],
            ['and', 'C'],
            ['or', 'D'],
            ['except', 'E'],
        ]);
    });

    it('says the whole subject is covered, apart from the exclusions', () => {
        const lines = conditionLines({
            ...emptyDraft(),
            coverage: 'all',
            exclusions: [row('product.brand', 'A')],
        });
        expect(lines.map(l => [l.join, l.sliceKey])).toEqual([
            ['', ''],
            ['except', 'product.brand'],
        ]);
    });
});
