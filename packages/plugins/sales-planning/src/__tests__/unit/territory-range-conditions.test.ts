import { describe, expect, it, vi } from 'vitest';

import { KpiFactSourceService } from '../../kpi-fact-source.service';
import { splitSlices, withSelection } from '../../territory-range-split';
import type { RangeWindow, SliceSelection } from '../../territory-range-split';
import { matchingCustomers, type EvaluatedRow } from '../../territory-range-verify';

const saved = (customer: string, product: string, from: string, to: string) => ({
    customerErpId: customer,
    productErpId: product,
    validFrom: from,
    validTo: to,
});
const now = (product: string, from: string, to: string): EvaluatedRow => ({
    productErpId: product,
    from,
    to,
});
const quarter = [now('p1', '2026-01-01', '2026-04-01'), now('p2', '2026-02-01', '2026-04-01')];

describe('matchingCustomers', () => {
    it('matches a saved range equal to the evaluated one on the days the customer has it', () => {
        const found = matchingCustomers(
            [
                saved('c1', 'p1', '2026-01-01', '2026-02-01'),
                saved('c1', 'p1', '2026-02-01', '2026-04-01'),
                saved('c1', 'p2', '2026-02-01', '2026-04-01'),
                // A member from March only: the rules before that day are not compared.
                saved('c2', 'p1', '2026-03-01', '2026-04-01'),
                saved('c2', 'p2', '2026-03-01', '2026-04-01'),
            ],
            quarter,
        );
        expect([...found]).toEqual([
            ['c1', [{ from: '2026-01-01', to: '2026-04-01' }]],
            ['c2', [{ from: '2026-03-01', to: '2026-04-01' }]],
        ]);
    });

    it.each([
        ['the rules give one more product', [saved('c', 'p1', '2026-03-01', '2026-04-01')]],
        [
            'the saved range holds a product the rules no longer give',
            [
                saved('c', 'p1', '2026-03-01', '2026-04-01'),
                saved('c', 'p2', '2026-03-01', '2026-04-01'),
                saved('c', 'gone', '2026-03-01', '2026-04-01'),
            ],
        ],
        [
            'a product has other days',
            [
                saved('c', 'p1', '2026-01-01', '2026-04-01'),
                saved('c', 'p2', '2026-03-01', '2026-04-01'),
            ],
        ],
    ])('does not match when %s', (_, rows) => {
        expect(matchingCustomers(rows, quarter).size).toBe(0);
    });
});

const day = (d: string): Date => new Date(`${d}T00:00:00Z`);
const days = { validFrom: day('2026-01-01'), validTo: day('2026-02-01') };
const base = { manufacturerIds: ['kpi-brand'], productCategoryIds: [], customerGroupIds: [] };
const slices = (window: Partial<RangeWindow>, filters = base) =>
    splitSlices('product', ['c'], new Map([['c', [{ ...days, ...window }]]]), filters);
const selection = (include: SliceSelection['include']): SliceSelection[] => [
    { ...days, include, exclude: [{ productIds: ['k-out'] }] },
];

describe('range conditions under a product rule selection', () => {
    const range = { include: [{ productCategoryIds: ['cat'] }], exclude: [{ productIds: ['r'] }] };

    it('keeps the lone range include in the condition and unites the excludes', () => {
        const [entry] = withSelection(
            slices(range),
            selection([{ productIds: ['k1'] }, { manufacturerIds: ['k2'] }]),
        )!;
        expect(entry.slice.condition).toEqual({
            manufacturerIds: ['kpi-brand'],
            productCategoryIds: ['cat'],
        });
        expect(entry.slice.includeConditions).toHaveLength(2);
        expect(entry.slice.excludeConditions).toEqual([
            { productIds: ['r'] },
            { productIds: ['k-out'] },
        ]);
    });

    it('takes the selection into the condition when the range has several includes', () => {
        const [entry] = withSelection(
            slices({ include: [{ productIds: ['a'] }, { manufacturerIds: ['b'] }], exclude: [] }),
            selection([{ productCategoryIds: ['k'] }]),
        )!;
        expect(entry.slice.condition).toMatchObject({ productCategoryIds: ['k'] });
        expect(entry.slice.includeConditions).toHaveLength(2);
    });

    it('answers null when neither side fits the condition exactly', () => {
        expect(
            withSelection(
                slices({ include: [{ manufacturerIds: ['r'] }], exclude: [] }),
                selection([{ manufacturerIds: ['k'] }]),
            ),
        ).toBeNull();
    });
});

describe('ids or conditions', () => {
    const run = async (calls: (condition: boolean) => number) => {
        const query = vi.fn(async () => ({
            state: 'OK',
            rows: [],
            limitedToVisibleCustomers: false,
        }));
        const source = new KpiFactSourceService(
            {} as never,
            {} as never,
            {
                query,
                visibleScope: async () => ({ visible: null }),
                resolveGroups: async () => ({
                    state: 'OK',
                    productCategoryIds: [],
                    customerGroupIds: [],
                    empty: false,
                }),
                callsFor: (list: Array<{ includeConditions?: unknown }>) =>
                    calls(list[0].includeConditions !== undefined),
            } as never,
        );
        await source.fetchSplit(
            {} as never,
            {
                basis: 'orders',
                mode: 'product',
                period: { from: days.validFrom, to: days.validTo },
                filters: { manufacturerIds: [], organizationIds: [], groupFilters: [] } as never,
                customers: ['c'],
                windows: new Map([['c', [{ ...days, productIds: ['p'] }]]]),
                conditionWindows: new Map([
                    ['c', [{ ...days, include: [{ manufacturerIds: ['m'] }], exclude: [] }]],
                ]),
                selection: null,
            },
            { budget: { remaining: 25, exceeded: false }, scope: null },
        );
        const input = (query.mock.calls[0] as unknown[])[1] as {
            slices: Array<{ includeConditions?: unknown; condition?: { productIds?: string[] } }>;
        };
        return input.slices[0];
    };

    it('sends conditions when they take no more calls, also when the ids do not fit at all', async () => {
        expect((await run(() => 1)).includeConditions).toEqual([{ manufacturerIds: ['m'] }]);
        expect((await run(c => (c ? 3 : Infinity))).includeConditions).toBeDefined();
    });

    it('keeps the saved ids when the conditions would take more calls', async () => {
        expect((await run(c => (c ? 2 : 1))).condition?.productIds).toEqual(['p']);
    });
});
