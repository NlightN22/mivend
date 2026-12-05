import { describe, expect, it, vi } from 'vitest';

import { KpiFactSourceService, type LineRead } from '../../kpi-fact-source.service';
import type { TurnoverSlice } from '@mivend/plugin-analytics';

const filters = { manufacturerIds: [], organizationIds: [], groupFilters: [] };
const selection = [
    {
        validFrom: new Date('2026-12-01T00:00:00Z'),
        validTo: new Date('2027-01-01T00:00:00Z'),
        include: [{ manufacturerIds: ['brand'] }],
        exclude: [],
    },
];

interface Setup {
    managers?: ReadonlySet<string> | null;
    visible?: ReadonlySet<string> | null;
    amounts?: Record<string, string>;
}

function make({ managers = null, visible = null, amounts = {} }: Setup) {
    const query = vi.fn(async (_ctx: unknown, input: { slices: TurnoverSlice[] }) => ({
        state: 'OK',
        limitedToVisibleCustomers: visible !== null,
        rows: input.slices.flatMap(slice => {
            const owner = slice.counterpartyManagerIds?.[0] ?? slice.customerIds[0];
            const kind = slice.sliceId[0];
            const amount = amounts[`${kind}:${owner}`];
            return amount
                ? [{ sliceId: slice.sliceId, currency: 'RUB', productAmount: amount }]
                : [];
        }),
    }));
    const source = new KpiFactSourceService(
        {} as never,
        {} as never,
        {
            query,
            resolveGroups: async () => ({
                state: 'OK',
                productCategoryIds: [],
                customerGroupIds: ['group'],
                empty: false,
            }),
            visibleScope: async () => ({ visible, managers }),
            callsFor: () => 1,
        } as never,
    );
    const line = {
        basis: 'orders',
        mode: 'primary',
        period: { from: selection[0].validFrom, to: selection[0].validTo },
        filters,
        customers: ['c1'],
        windows: new Map(),
        selection,
        managers: new Map([
            ['m1', ['co1']],
            ['m2', []],
        ]),
    } as unknown as LineRead;
    const read = () =>
        source.fetchSplit({} as never, line, {
            budget: { remaining: 25, exceeded: false },
            scope: null,
        });
    return { read, query };
}

describe('manager lines over product rules', () => {
    it('adds the main manager selector and the other listed customers, both cut by the rules', async () => {
        const { read, query } = make({
            amounts: { 'a:c1': '1.00', 'g:m1': '10.00', 'h:co1': '0.50' },
        });
        const tables = await read();
        const sent = query.mock.calls[0][1].slices;
        expect(sent.map(s => [s.customerIds, s.counterpartyManagerIds])).toEqual([
            [['c1'], undefined],
            [[], ['m1']],
            [['co1'], undefined],
            [[], ['m2']],
        ]);
        for (const slice of sent) {
            expect(slice.customerGroupIds).toEqual(['group']);
            expect(slice.includeConditions).toEqual([{ manufacturerIds: ['brand'] }]);
        }
        expect([...tables!.values]).toEqual([['c1', 100]]);
        expect([...tables!.managers!.values]).toEqual([
            ['m1', 1050],
            ['m2', 0],
        ]);
        expect(tables!.managers!.complete).toBe(true);
    });

    it('asks nothing about a manager outside the team of the viewer and gives it no zero', async () => {
        const { read, query } = make({ managers: new Set(['m1']) });
        const tables = await read();
        const asked = query.mock.calls[0][1].slices.flatMap(s => s.counterpartyManagerIds ?? []);
        expect(asked).toEqual(['m1']);
        expect([...tables!.managers!.values]).toEqual([['m1', 0]]);
        expect(tables!.managers!.complete).toBe(false);
    });

    it('leaves a manager without a line unknown for a viewer limited to some customers', async () => {
        const { read } = make({ visible: new Set(['c1', 'co1']), amounts: { 'h:co1': '2.00' } });
        const tables = await read();
        expect([...tables!.managers!.values]).toEqual([['m1', 200]]);
        expect(tables!.managers!.complete).toBe(false);
    });
});
