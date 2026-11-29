import { describe, expect, it } from 'vitest';
import type { SalesPlanLine } from '../../api/salesPlans';
import { childRows, replacementLines } from '../../utils/salesPlanSubtree';

const line = (
    id: string,
    kind: string,
    parentLineId: string,
    amount: number,
    proposal: number | null = null,
): SalesPlanLine =>
    ({
        id,
        kind,
        parentLineId,
        subjectId: `s${id}`,
        subjectName: `Name ${id}`,
        metric: 'turnover',
        targetAmount: amount,
        proposalAmount: proposal,
        amount,
    }) as unknown as SalesPlanLine;

// manager line "m" with customers c1 (brand b1 below) and c2.
const subtree = [
    line('c1', 'customer', 'm', 100, 90),
    line('b1', 'brand', 'c1', 40),
    line('c2', 'customer', 'm', 50),
];

describe('children editor lines', () => {
    it('lists only the direct children', () => {
        expect(childRows(subtree, 'm').map(r => [r.key, r.name, r.amount, r.stored])).toEqual([
            ['c1', 'Name c1', 100, true],
            ['c2', 'Name c2', 50, true],
        ]);
    });

    it('resends an untouched subtree unchanged, direct children as roots of the call', () => {
        const rows = childRows(subtree, 'm');
        const out = replacementLines(subtree, 'm', rows, 'customer', 'turnover');
        expect(out.map(l => [l.key, l.parentKey, l.amount, l.proposalAmount])).toEqual([
            ['c1', null, 100, 90],
            ['b1', 'c1', 40, null],
            ['c2', null, 50, null],
        ]);
    });

    it('drops a removed child together with everything below it', () => {
        const rows = childRows(subtree, 'm').filter(r => r.key !== 'c1');
        const out = replacementLines(subtree, 'm', rows, 'customer', 'turnover');
        expect(out.map(l => l.key)).toEqual(['c2']);
    });

    it('adds a new child at zero and carries an edited amount as target and amount', () => {
        const rows = childRows(subtree, 'm').map(r => (r.key === 'c2' ? { ...r, amount: 70 } : r));
        rows.push({ key: 'new:cx', stored: false, subjectId: 'cx', name: 'New', amount: 0 });
        const out = replacementLines(subtree, 'm', rows, 'customer', 'turnover');
        const c2 = out.find(l => l.key === 'c2');
        expect([c2?.targetAmount, c2?.amount]).toEqual([70, 70]);
        const added = out.at(-1);
        expect(added).toMatchObject({
            key: 'new:cx',
            parentKey: null,
            kind: 'customer',
            subjectId: 'cx',
            metric: 'turnover',
            amount: 0,
            proposalAmount: null,
        });
    });
});
