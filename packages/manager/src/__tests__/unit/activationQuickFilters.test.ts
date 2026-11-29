import { describe, expect, it } from 'vitest';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    quickValues,
    withQuickValues,
} from '../../components/bulk-operations/activationQuickFilters';

const inn = { columnKey: 'inn', operator: 'contains', value: '77' } as const;

describe('activation quick filters are views onto builder conditions', () => {
    it('sets, replaces and clears one column without touching the others', () => {
        let c = withQuickValues([inn], 'branch', ['b1']);
        expect(c).toEqual([inn, { columnKey: 'branch', operator: 'in', value: ['b1'] }]);
        expect(quickValues(c, 'branch')).toEqual(['b1']);
        c = withQuickValues(c, 'branch', ['b1', 'b2']);
        expect(c.filter(x => x.columnKey === 'branch')).toHaveLength(1);
        expect(quickValues(c, 'branch')).toEqual(['b1', 'b2']);
        expect(withQuickValues(c, 'branch', [])).toEqual([inn]);
    });

    it('ignores a condition of the same column with another operator', () => {
        expect(
            quickValues([{ columnKey: 'branch', operator: 'notIn', value: ['b1'] }], 'branch'),
        ).toEqual([]);
    });

    it('keeps an excluding condition of the column when the in-list changes', () => {
        const notIn: FilterCondition = { columnKey: 'branch', operator: 'notIn', value: ['b9'] };
        expect(withQuickValues([notIn], 'branch', ['b1'])).toEqual([
            notIn,
            { columnKey: 'branch', operator: 'in', value: ['b1'] },
        ]);
    });
});
