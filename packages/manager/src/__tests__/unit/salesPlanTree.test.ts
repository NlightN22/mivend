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
        expect(tree.rows.value.map(r => [r.node.line.id, r.node.depth, r.node.expanded])).toEqual([
            ['d', 0, true],
            ['h', 1, false],
        ]);
        await tree.toggle('d');
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['d']);
        await tree.toggle('d');
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['d', 'h']);
    });

    it('keeps the open parents open and the closed ones closed after a reload', async () => {
        const tree = useSalesPlanTree(
            () => 'v1',
            () => 'turnover',
        );
        await tree.reload();
        await tree.reload();
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['d', 'h']);
        await tree.toggle('d');
        await tree.reload();
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['d']);
    });

    it('marks a failed load-more on its parent so the row can offer a retry, and clears it on success', async () => {
        const full = Array.from({ length: 100 }, (_, i) => line(`c${i}`, 'head', 'd'));
        let failNext = false;
        fetchLines.mockImplementation(async (_v, _m, parent: string | null, skip: number) => {
            if (parent === null) return [line('d', 'department')];
            if (skip > 0 && failNext) throw new Error('boom');
            return skip === 0 ? full : [line('last', 'head', 'd')];
        });
        const tree = useSalesPlanTree(
            () => 'v1',
            () => 'turnover',
        );
        await tree.reload();
        const parent = tree.rows.value[0].node;
        expect(tree.rows.value.at(-1)?.more).toBe(true);

        failNext = true;
        await expect(tree.loadMore('d')).resolves.toBeUndefined();
        expect(parent.moreFailed).toBe(true);
        expect(parent.loading).toBe(false);

        failNext = false;
        await tree.loadMore('d');
        expect(parent.moreFailed).toBe(false);
        expect(tree.rows.value.some(r => r.node.line.id === 'last')).toBe(true);
    });
});

describe('sales plan tree roots', () => {
    it('opens the top lines one level on the first load, whatever kind they are', async () => {
        fetchLines.mockReset();
        fetchLines.mockImplementation(async (_v, _m, parent: string | null) => {
            if (parent === null) return [line('m', 'manager')];
            if (parent === 'm') return [line('c', 'customer', 'm')];
            return [];
        });
        const tree = useSalesPlanTree(
            () => 'v1',
            () => 'turnover',
        );
        await tree.reload();
        expect(tree.rows.value.map(r => [r.node.line.id, r.node.depth])).toEqual([
            ['m', 0],
            ['c', 1],
        ]);
        await tree.toggle('m');
        await tree.reload();
        expect(tree.rows.value.map(r => r.node.line.id)).toEqual(['m']);
    });
});
