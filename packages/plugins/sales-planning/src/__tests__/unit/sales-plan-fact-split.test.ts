import { describe, expect, it, vi } from 'vitest';

import { KpiFactSourceService } from '../../kpi-fact-source.service';
import { SalesPlanFactService } from '../../sales-plan-fact.service';
import type { TerritoryRanges } from '../../territory-range-rows.service';

const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';
const WHOLE = [{ from: '2026-01-01', to: null }];
const LINKS = new Map([
    [`${P1}|c1`, WHOLE],
    [`${P2}|c2`, WHOLE],
]);

const line = (id: number, parent: number | null, kind: string, subject: string): object => ({
    id,
    parentLineId: parent,
    kind,
    subjectId: subject,
    metric: 'turnover',
    amount: 0,
});
const shown = [
    line(1, null, 'department', 'dept'),
    line(2, 1, 'head', 'head-1'),
    line(3, 2, 'manager', 'mgr-1'),
    line(4, 3, 'partner', P1),
    line(5, 3, 'partner', P2),
];
const kpi = {
    name: 't',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: [],
};

// Slice ids follow the customer order of the plan: a0/a1 are all lines of c1/c2, p0.0 the range window of c1.
const sliceAnswer = (state = 'OK', limited = false): ReturnType<typeof vi.fn> =>
    vi.fn(async (_ctx: unknown, input: { slices: Array<{ sliceId: string }> }) => ({
        state,
        limitedToVisibleCustomers: limited,
        rows: input.slices.map(s => ({
            sliceId: s.sliceId,
            currency: 'RUB',
            productAmount: { a0: '1000.00', a1: '500.00', 'p0.0': '300.00' }[s.sliceId] ?? '0.00',
        })),
    }));

interface Made {
    service: SalesPlanFactService;
    query: ReturnType<typeof vi.fn>;
    visibleScope: ReturnType<typeof vi.fn>;
    orders: { query: ReturnType<typeof vi.fn> };
}

const resolved = (over: object = {}): ReturnType<typeof vi.fn> =>
    vi.fn(async () => ({
        state: 'OK',
        productCategoryIds: [],
        customerGroupIds: [],
        empty: false,
        ...over,
    }));

// A frozen KPI with a product category set and a customer group set.
const filteredKpi = {
    ...kpi,
    filters: [{ setCode: 'cats' }, { setCode: 'groups' }],
};
const sets = {
    cats: {
        dimension: 'productGroup',
        runs: [{ from: '2026-12', to: '2026-12', members: ['11'] }],
    },
    groups: {
        dimension: 'customerGroup',
        runs: [{ from: '2026-12', to: '2026-12', members: ['22'] }],
    },
};

function make(
    ranges: TerritoryRanges | null,
    basis: 'orders' | 'sales' = 'orders',
    query = sliceAnswer(),
    resolveGroups = resolved(),
    frozen: { kpi: object; sets: object } = { kpi, sets: {} },
): Made {
    const orders = {
        query: vi.fn(async () => ({ state: 'OK', rows: [], limitedToVisibleCustomers: false })),
    };
    const visibleScope = vi.fn(async () => ({ visible: null }));
    const source = new KpiFactSourceService(
        orders as never,
        {} as never,
        { query, visibleScope, resolveGroups } as never,
    );
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                    territoryId: 9,
                }),
            }),
        } as never,
        {
            visibleLines: async () => ({
                version: {
                    planId: 1,
                    basis,
                    snapshot: { kpis: { turnover: frozen.kpi }, sets: frozen.sets },
                },
                shown,
            }),
        } as never,
        source,
        { rangesFor: async () => ranges } as never,
        { pending: async () => [] } as never,
        { windows: async () => null } as never,
        { membership: async () => LINKS } as never,
        {} as never,
        {} as never,
        {} as never,
    );
    return { service, query, visibleScope, orders };
}

const ranges = (mode: 'primary' | 'product'): TerritoryRanges => ({
    mode,
    rows: [
        {
            unit: `${P1}|c1`,
            productErpId: 'p1',
            productTerritoryId: 5,
            validFrom: '2026-01-01',
            validTo: null,
        },
    ],
    membership: LINKS,
});
const ctx = {} as never;
const facts = async (
    s: Made,
    parent: number | null = 3,
): Promise<
    Map<
        string,
        { fact: number | null; unavailableReason: string | null; outsideFact: number | null }
    >
> => new Map((await s.service.fact(ctx, 1, parent, true)).rows.map(r => [r.lineId, r]));

describe('territory plan fact by product range', () => {
    it('keeps the plain path when no member has a product range', async () => {
        const s = make(null);
        await facts(s);
        expect(s.query).not.toHaveBeenCalled();
        expect(s.orders.query).toHaveBeenCalled();
    });

    it('a primary plan reads every customer over lines: the one with a window and the one without share a basis', async () => {
        const s = make(ranges('primary'));
        const rows = await facts(s);
        expect(rows.get('4')?.fact).toBe(70_000);
        expect(rows.get('5')?.fact).toBe(50_000);
        const ids = s.query.mock.calls[0][1].slices.map((x: { sliceId: string }) => x.sliceId);
        expect(ids).toEqual(['a0', 'p0.0', 'a1']);
        expect(s.orders.query).not.toHaveBeenCalled();
    });

    it('the manager and head lines are the sums of the customer figures, never a separate manager-dimension call', async () => {
        const s = make(ranges('primary'));
        const rows = new Map([
            ...(await facts(s, null)).entries(),
            ...(await facts(s, 1)).entries(),
            ...(await facts(s, 2)).entries(),
        ]);
        expect(rows.get('3')?.fact).toBe(120_000);
        expect(rows.get('2')?.fact).toBe(120_000);
        expect(rows.get('3')?.outsideFact).toBeNull();
        expect(s.orders.query).not.toHaveBeenCalled();
    });

    it('a product plan counts only the range: the product manager gets the range, the customers without one zero', async () => {
        const s = make(ranges('product'));
        const rows = await facts(s);
        expect(rows.get('4')?.fact).toBe(30_000);
        expect(rows.get('5')?.fact).toBe(0);
        expect(s.query.mock.calls[0][1].slices.map((x: { sliceId: string }) => x.sliceId)).toEqual([
            'p0.0',
        ]);
        expect((await facts(s, 2)).get('3')?.fact).toBe(30_000);
    });

    it('the sales basis splits over sale lines and marks the figure as revenue without VAT', async () => {
        const s = make(ranges('primary'), 'sales');
        const rows = await facts(s);
        expect(s.query.mock.calls[0][1]).toMatchObject({ basis: 'SALES' });
        expect(rows.get('4')).toMatchObject({ fact: 70_000, linesWithoutVat: true });
    });

    it('no figure when the slices answer is unavailable', async () => {
        const rows = await facts(make(ranges('primary'), 'orders', sliceAnswer('UNAVAILABLE')));
        expect(rows.get('4')).toMatchObject({
            fact: null,
            unavailableReason: 'analytics unavailable',
        });
    });

    it('reads the viewer scope once per fact read, however many calls it makes', async () => {
        const s = make(ranges('primary'));
        await facts(s);
        expect(s.visibleScope).toHaveBeenCalledTimes(1);
    });
});

describe('split call budget', () => {
    it('a read over the shared slice call budget answers too large for every figure, never a partial one', async () => {
        const query = vi.fn(async (_ctx: unknown, input: { budget: { exceeded: boolean } }) => {
            input.budget.exceeded = true;
            return { state: 'TOO_LARGE', rows: [], limitedToVisibleCustomers: false };
        });
        const rows = await facts(make(ranges('primary'), 'orders', query as never));
        expect(rows.get('4')).toMatchObject({
            fact: null,
            unavailableReason: 'fact request too large',
        });
        expect(rows.get('5')).toMatchObject({
            fact: null,
            unavailableReason: 'fact request too large',
        });
    });

    it('a query too large on its own answers too large, not the generic unavailable reason', async () => {
        const query = vi.fn(async () => ({
            state: 'TOO_LARGE',
            rows: [],
            limitedToVisibleCustomers: false,
        }));
        const rows = await facts(make(ranges('primary'), 'orders', query as never));
        expect(rows.get('4')).toMatchObject({
            fact: null,
            unavailableReason: 'fact request too large',
        });
    });
});

describe('split fact with category and customer group filters', () => {
    const filtered = (
        mode: 'primary' | 'product',
        resolveGroups: ReturnType<typeof vi.fn>,
        basis: 'orders' | 'sales' = 'orders',
    ): Made => make(ranges(mode), basis, sliceAnswer(), resolveGroups, { kpi: filteredKpi, sets });
    const both = { productCategoryIds: ['cat-erp'], customerGroupIds: ['group-erp'] };

    it.each(['primary', 'product'] as const)(
        'a %s plan resolves the frozen members and filters every slice',
        async mode => {
            const resolveGroups = resolved(both);
            const s = filtered(mode, resolveGroups);
            expect((await facts(s)).get('4')?.fact).toBe(mode === 'primary' ? 70_000 : 30_000);
            expect(resolveGroups.mock.calls[0][1]).toEqual([
                { kind: 'PRODUCT_CATEGORY', ids: ['11'] },
                { kind: 'CUSTOMER_GROUP', ids: ['22'] },
            ]);
            for (const slice of s.query.mock.calls[0][1].slices) {
                expect(slice.customerIds).toHaveLength(1);
                expect(slice.customerGroupIds).toEqual(['group-erp']);
                expect(slice.condition.productCategoryIds).toEqual(['cat-erp']);
            }
        },
    );

    it.each(['primary', 'product'] as const)(
        'a %s plan whose group filter resolves to nothing asks nothing and gives no figure',
        async mode => {
            const s = filtered(mode, resolved({ customerGroupIds: ['group-erp'], empty: true }));
            const rows = await facts(s);
            expect(rows.get('4')?.fact).toBeNull();
            expect(rows.get('5')?.fact).toBeNull();
            expect(s.query).not.toHaveBeenCalled();
            expect(s.orders.query).not.toHaveBeenCalled();
        },
    );

    it('a group list over the cap answers too large and asks nothing', async () => {
        const s = filtered(
            'primary',
            vi.fn(async () => ({ state: 'TOO_LARGE' })),
        );
        expect((await facts(s)).get('4')).toMatchObject({
            fact: null,
            unavailableReason: 'fact request too large',
        });
        expect(s.query).not.toHaveBeenCalled();
    });

    it('the sales basis takes the group filter into every slice', async () => {
        const s = make(ranges('primary'), 'sales', sliceAnswer(), resolved(both), {
            kpi: { ...kpi, filters: [{ setCode: 'groups' }] },
            sets,
        });
        expect((await facts(s)).get('4')).toMatchObject({ unavailableReason: null });
        expect(s.query.mock.calls[0][1].slices[0]).toMatchObject({
            customerGroupIds: ['group-erp'],
        });
    });
});
