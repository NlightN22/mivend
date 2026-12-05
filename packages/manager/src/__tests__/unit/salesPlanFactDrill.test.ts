import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const api = vi.hoisted(() => ({ lines: vi.fn(), facts: vi.fn() }));
vi.mock('../../api/salesPlans', () => ({
    SALES_PLAN_LINES_PAGE: 2,
    fetchSalesPlanLines: api.lines,
}));
vi.mock('../../api/salesPlanFrozen', () => ({ fetchLineFacts: api.facts }));

import { drillRows, useSalesPlanFactDrill } from '../../composables/useSalesPlanFactDrill';

const line = (id: string) => ({ id, kind: 'customer' });
const fact = (lineId: string, value: number) => ({ lineId, fact: value });

beforeEach(() => {
    api.lines.mockReset();
    api.facts.mockReset();
});

describe('sales plan fact drill', () => {
    it('opens a line with the fact of the lines below, a page at a time', async () => {
        api.lines.mockResolvedValueOnce([line('a'), line('b')]).mockResolvedValueOnce([line('c')]);
        api.facts.mockResolvedValueOnce([fact('a', 1)]).mockResolvedValueOnce([fact('c', 3)]);
        const drill = useSalesPlanFactDrill(
            () => '1',
            () => 'k',
        );
        await drill.toggle('m');
        expect(drillRows(drill.nodes, 'm').map(r => r.type)).toEqual(['line', 'line', 'state']);
        await drill.load('m');
        expect(api.lines).toHaveBeenLastCalledWith('1', 'k', 'm', 2);
        expect(api.facts).toHaveBeenLastCalledWith('1', ['c']);
        const rows = drillRows(drill.nodes, 'm');
        expect(rows.map(r => r.type === 'line' && r.child.fact?.fact)).toEqual([1, undefined, 3]);
        await drill.toggle('m');
        expect(drillRows(drill.nodes, 'm')).toEqual([]);
    });

    it('offers a retry after a failed read, never rows without their fact', async () => {
        api.lines.mockResolvedValue([line('a')]);
        api.facts.mockRejectedValueOnce(new Error('down')).mockResolvedValue([fact('a', 1)]);
        const drill = useSalesPlanFactDrill(
            () => '1',
            () => 'k',
        );
        await drill.toggle('m');
        expect(drillRows(drill.nodes, 'm')).toMatchObject([
            { type: 'state', node: { failed: true } },
        ]);
        await drill.load('m');
        expect(drillRows(drill.nodes, 'm')).toHaveLength(1);
    });

    it('forgets the open lines and drops a late answer when the metric changes', async () => {
        let answer: (v: unknown[]) => void = () => {};
        api.lines.mockReturnValue(new Promise(resolve => (answer = resolve)));
        api.facts.mockResolvedValue([]);
        const metric = ref('k');
        const drill = useSalesPlanFactDrill(
            () => '1',
            () => metric.value,
        );
        const pending = drill.toggle('m');
        metric.value = 'other';
        await nextTick();
        answer([line('a')]);
        await pending;
        expect(drill.nodes.size).toBe(0);
    });
});
