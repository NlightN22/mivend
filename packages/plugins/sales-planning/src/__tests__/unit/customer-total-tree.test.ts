import { ReportingGraph, type ReportingEdge } from '@mivend/plugin-access-control';
import { describe, expect, it } from 'vitest';

import { uncoveredMonths } from '../../totals/customer-total-months';
import { levelTree, type PersonTotals } from '../../totals/customer-total-tree';

const person = (id: string | null, total: number | null): PersonTotals => ({
    person: id,
    customers: 1,
    total,
    primaryAmount: total,
    productAmount: null,
    missingPrimary: 0,
    missingProduct: 0,
    draftOnly: 0,
    notAdded: 0,
    otherTerritory: 0,
});
const edge = (erpId: string, ...headErpIds: string[]): ReportingEdge => ({ erpId, headErpIds });

describe('levelTree', () => {
    // m reports to two heads under the same top.
    const edges = new ReportingGraph([
        edge('a', 'top'),
        edge('b', 'top'),
        edge('m', 'a', 'b'),
        edge('top'),
    ]);

    it('counts a person with two heads once above them', () => {
        const tree = levelTree([person('m', 10), person(null, 5)], edges, null, null);
        expect(tree.totals).toMatchObject({ customers: 2, total: 15 });
        expect(tree.children.map(c => [c.erpId, c.totals.total])).toEqual([['top', 10]]);
        expect(tree.directCustomers).toBe(1);
        const top = levelTree([person('m', 10)], edges, null, 'top');
        expect(top.totals.total).toBe(10);
        expect(top.children.map(c => c.erpId)).toEqual(['a', 'b']);
    });

    it('keeps the total null when nothing is counted and survives a cycle', () => {
        const cycle = new ReportingGraph([edge('x', 'y'), edge('y', 'x')]);
        const tree = levelTree([person('x', null)], cycle, null, null);
        expect(tree.totals).toMatchObject({ customers: 1, total: null });
        expect(tree.children).toHaveLength(1);
    });

    it('gives the path from the caller down', () => {
        expect(levelTree([person('m', 1)], edges, 'top', 'm').path).toEqual(['top', 'a', 'm']);
    });
});

describe('uncoveredMonths', () => {
    const year = { from: '2999-01-01', to: '2999-03-31' };

    it('needs every wanted day of a month covered', () => {
        expect(uncoveredMonths(year, [year], [{ from: '2999-01-01', to: '2999-02-27' }])).toEqual([
            '2999-02',
            '2999-03',
        ]);
    });

    it('asks only for the days of the membership', () => {
        const member = { from: '2999-02-10', to: '2999-02-20' };
        expect(uncoveredMonths(year, [member], [{ from: '2999-02-01', to: '2999-02-28' }])).toEqual(
            [],
        );
    });
});
