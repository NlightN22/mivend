import { describe, expect, it } from 'vitest';
import {
    amountsByCell,
    assignmentKey,
    buildAssignmentItems,
    rootsTotal,
    sumAssigned,
} from '../../utils/companyAssignments';
import { isPinnedLine } from '../../utils/pinnedLine';

const parse = (_metric: string, text: string): number | null => {
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
};

describe('company assignments', () => {
    it('keeps only typed cells and refuses an unparsable one', () => {
        const typed = {
            [assignmentKey('1', 'turnover')]: '500',
            [assignmentKey('2', 'turnover')]: ' ',
        };
        expect(buildAssignmentItems(['1', '2'], ['turnover'], typed, parse)).toEqual([
            { territoryId: '1', metric: 'turnover', amount: 500 },
        ]);
        expect(
            buildAssignmentItems(
                ['1'],
                ['turnover'],
                { [assignmentKey('1', 'turnover')]: 'x' },
                parse,
            ),
        ).toBeNull();
    });

    it('sums per KPI and reads saved rows', () => {
        const cells = amountsByCell([
            {
                versionId: '1',
                territoryId: '1',
                territoryName: 'a',
                metric: 'turnover',
                amount: '300',
            },
            {
                versionId: '1',
                territoryId: '2',
                territoryName: 'b',
                metric: 'turnover',
                amount: 200,
            },
        ]);
        expect(sumAssigned(cells, ['1', '2', '3'], 'turnover')).toBe(500);
        expect(sumAssigned(cells, ['1'], 'weight')).toBe(0);
    });

    it('pins the head line and the top department line only', () => {
        expect(isPinnedLine({ kind: 'head', parentLineId: '1' })).toBe(true);
        expect(isPinnedLine({ kind: 'department', parentLineId: null })).toBe(true);
        expect(isPinnedLine({ kind: 'manager', parentLineId: '1' })).toBe(false);
        expect(isPinnedLine({ kind: 'department', parentLineId: '2' })).toBe(false);
    });

    it('reads the company amount from one root line and refuses a full page', () => {
        expect(rootsTotal([{ amount: '1200000000' }], 100)).toBe(1200000000);
        expect(rootsTotal([], 100)).toBe(0);
        expect(
            rootsTotal(
                Array.from({ length: 100 }, () => ({ amount: 1 })),
                100,
            ),
        ).toBeNull();
    });
});
