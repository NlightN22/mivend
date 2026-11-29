import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesPlanLine } from '../../api/salesPlans';

const fetchLines = vi.hoisted(() => vi.fn());
vi.mock('../../api/salesPlans', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlans')>()),
    fetchSalesPlanLines: fetchLines,
}));

import { useSalesPlanTree } from '../../composables/useSalesPlanTree';

const line = (id: string, kind: string, parentLineId: string | null = null): SalesPlanLine =>
    ({ id, kind, parentLineId, subjectId: id, subjectName: id }) as unknown as SalesPlanLine;

describe('sales plan tree', () => {
    beforeEach(() => {
        fetchLines.mockReset();
        fetchLines.mockImplementation(async (_v, _m, parent: string | null) => {
            if (parent === null) return [line('d', 'department')];
            if (parent === 'd') return [line('h', 'head', 'd')];
            return [];
        });
    });

    it('shows children directly under their parent, one level deeper, and hides them on collapse', async () => {
        const tree = useSalesPlanTree(
            () => 'v1',
            () => 'turnover',
        );
        await tree.reload();
        expect(tree.rows.value.map(r => [r.node.line.id, r.node.depth])).toEqual([['d', 0]]);
        await tree.toggle('d');
        expect(tree.rows.value.map(r => [r.node.line.id, r.node.depth, r.node.expanded])).toEqual([
            ['d', 0, true],
            ['h', 1, false],
        ]);
        await tree.toggle('d');
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['d']);
    });

    it('keeps the open parents open after a reload', async () => {
        const tree = useSalesPlanTree(
            () => 'v1',
            () => 'turnover',
        );
        await tree.reload();
        await tree.toggle('d');
        await tree.reload();
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['d', 'h']);
    });
});
