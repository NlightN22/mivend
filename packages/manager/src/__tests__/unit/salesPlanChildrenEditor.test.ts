import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesPlanLine } from '../../api/salesPlans';

const children = vi.hoisted(() => ({ changeLinesUnder: vi.fn(), searchSubjects: vi.fn() }));
const fetchLines = vi.hoisted(() => vi.fn());
vi.mock('../../api/salesPlanChildren', () => children);
vi.mock('../../api/salesPlans', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlans')>()),
    fetchSalesPlanLines: fetchLines,
}));

import { useChildrenEditor, type ChildrenEditor } from '../../composables/useChildrenEditor';

const line = (id: string, amount: number, proposal: number | null = null): SalesPlanLine =>
    ({
        id,
        kind: 'customer',
        parentLineId: 'm',
        subjectId: `s${id}`,
        subjectName: `Name ${id}`,
        metric: 'turnover',
        targetAmount: amount,
        proposalAmount: proposal,
        amount,
    }) as unknown as SalesPlanLine;

const parent = { id: 'm', kind: 'manager' } as unknown as SalesPlanLine;

async function loaded(): Promise<ChildrenEditor> {
    const editor = useChildrenEditor('v1', 'turnover', parent, 'customer');
    await editor.load();
    return editor;
}

describe('children editor', () => {
    beforeEach(() => {
        children.changeLinesUnder.mockReset().mockResolvedValue(undefined);
        children.searchSubjects.mockReset().mockResolvedValue([]);
        fetchLines.mockReset().mockResolvedValue([line('c1', 100, 90), line('c2', 50)]);
    });

    it('lists the stored children and sends nothing until something changed', async () => {
        const editor = await loaded();
        expect(editor.rows.value.map(r => [r.key, r.amount])).toEqual([
            ['c1', 100],
            ['c2', 50],
        ]);
        expect(editor.dirty.value).toBe(false);
    });

    it('sends only the added and re-priced rows as upserts and the removed ids', async () => {
        const editor = await loaded();
        editor.setAmount('c1', 120);
        editor.remove('c2');
        editor.add({ subjectId: 'cx', name: 'New customer' });
        expect(editor.dirty.value).toBe(true);
        expect(await editor.save()).toBe(true);
        expect(children.changeLinesUnder).toHaveBeenCalledWith(
            'v1',
            'm',
            [
                {
                    key: 'c1',
                    parentKey: null,
                    kind: 'customer',
                    subjectId: 'sc1',
                    metric: 'turnover',
                    targetAmount: 120,
                    proposalAmount: 90,
                    amount: 120,
                },
                {
                    key: 'new:cx',
                    parentKey: null,
                    kind: 'customer',
                    subjectId: 'cx',
                    metric: 'turnover',
                    targetAmount: 0,
                    proposalAmount: null,
                    amount: 0,
                },
            ],
            ['c2'],
        );
    });

    it('does not send a row that was re-priced and then removed, and ignores a duplicate subject', async () => {
        const editor = await loaded();
        editor.setAmount('c2', 70);
        editor.remove('c2');
        editor.add({ subjectId: 'sc1', name: 'Name c1' });
        expect(editor.rows.value.map(r => r.key)).toEqual(['c1']);
        await editor.save();
        expect(children.changeLinesUnder).toHaveBeenCalledWith('v1', 'm', [], ['c2']);
    });

    it('forgets an added row that is removed again and keeps the editor open on a failed save', async () => {
        const editor = await loaded();
        editor.add({ subjectId: 'cx', name: 'New' });
        editor.remove('new:cx');
        expect(editor.dirty.value).toBe(false);

        children.changeLinesUnder.mockRejectedValue(new Error('no'));
        editor.setAmount('c1', 5);
        expect(await editor.save()).toBe(false);
        expect(editor.saveFailed.value).toBe(true);
        expect(editor.saving.value).toBe(false);
    });
});
