import { describe, expect, it, vi, type Mock } from 'vitest';

import { claimedDays, mergeWindows, withMembership, type Membership } from '../../membership-days';
import { SalesPlanFactService } from '../../sales-plan-fact.service';
import { splitSlices, windowsByCustomer } from '../../territory-range-split';
import type { PlanBasis } from '../../types';

const DAY = 86_400_000;
const kpi = { name: 'K', unit: 'money', additive: true, factSource: 'turnover', filters: [] };
const snapshot = { kpis: { k: { ...kpi, definitionVersion: 1 } }, sets: {} };
const line = (
    id: number,
    parentLineId: number | null,
    kind: string,
    subjectId: string,
): object => ({
    id,
    parentLineId,
    kind,
    subjectId,
    metric: 'k',
    amount: 0,
});
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const P1 = uuid(1);
const P2 = uuid(2);
const unit = (partner: string, erpId: string): string => `${partner}|${erpId}`;

// Every day sells 1 to a counterparty and 100 to the manager, so a figure shows the days that were asked.
interface Harness {
    facts: () => Promise<Array<number | string | null>>;
    fetch: Mock;
}

function make(basis: PlanBasis, partners: string[], membership: Membership): Harness {
    const fetch = vi.fn(
        async (_c: unknown, _b: unknown, by: string, period: { from: Date; to: Date }) => {
            const days = Math.round((period.to.getTime() - period.from.getTime()) / DAY);
            const keys = by === 'manager' ? ['m'] : ['c1', 'c2', 'c3', 'x0'];
            const rate = by === 'manager' ? 100 : 1;
            return {
                values: new Map(keys.map(k => [k, days * rate])),
                complete: true,
                currency: 'RUB',
            };
        },
    );
    const shown = [
        line(1, null, 'department', 'd'),
        line(2, 1, 'manager', 'm'),
        ...partners.map((id, i) => line(3 + i, 2, 'partner', id)),
    ];
    const plan = { periodStart: DECEMBER.from, periodEnd: DECEMBER.to, territoryId: 9 };
    const service = new SalesPlanFactService(
        { getRepository: () => ({ findOneByOrFail: async () => plan }) } as never,
        {
            visibleLines: async () => ({
                version: { id: 1, planId: 1, basis, snapshot },
                shown,
            }),
        } as never,
        { fetch, fetchSplit: vi.fn() } as never,
        { rangesFor: async () => ({ mode: 'primary', rows: [], membership }) } as never,
        { pending: async () => [] } as never,
        { windows: async () => null } as never,
        { membership: async () => new Map() } as never,
        {} as never,
        {} as never,
        {} as never,
    );
    const facts = async (): Promise<Array<number | string | null>> =>
        (
            await service.fact({} as never, 1, null, true, [1, 2, ...partners.map((_, i) => 3 + i)])
        ).rows.map(row => row.fact ?? row.unavailableReason);
    return { facts, fetch };
}

// One counterparty linked to the first partner until the 15th and to the second one from it.
const moved: Membership = new Map([
    [unit(P1, 'c1'), [{ from: '2026-01-01', to: '2026-12-15' }]],
    [unit(P2, 'c1'), [{ from: '2026-12-15', to: null }]],
]);

describe.each(['orders', 'sales'] as const)('a mid-period move on the %s basis', basis => {
    it('counts the former partner up to the move and the new one from it, nothing twice', async () => {
        expect(await make(basis, [P1], moved).facts()).toEqual([14, 14, 14]);
        expect(await make(basis, [P2], moved).facts()).toEqual([17, 17, 17]);
    });

    it('asks each stretch of member days once and sums the lines above', async () => {
        const both = make(basis, [P1, P2], moved);
        expect(await both.facts()).toEqual([31, 31, 14, 17]);
        expect(both.fetch.mock.calls.filter(c => c[2] === 'customer')).toHaveLength(2);
    });

    it('adds up the counterparties of one partner, each on its own link days', async () => {
        const two: Membership = new Map([
            [unit(P1, 'c1'), [{ from: '2026-01-01', to: null }]],
            [unit(P1, 'c2'), [{ from: '2026-12-21', to: null }]],
        ]);
        expect(await make(basis, [P1], two).facts()).toEqual([42, 42, 42]);
    });

    it('keeps one read for the whole period when everybody was a member all of it', async () => {
        const whole: Membership = new Map([[unit(P1, 'c1'), [{ from: '2026-01-01', to: null }]]]);
        const f = make(basis, [P1], whole);
        expect(await f.facts()).toEqual([31, 31, 31]);
        expect(f.fetch.mock.calls.filter(c => c[2] === 'customer')).toHaveLength(1);
    });

    it('gives a partner without a member day zero and asks nothing for it', async () => {
        const f = make(basis, [P1], new Map([[unit(P1, 'c1'), []]]));
        expect(await f.facts()).toEqual([0, 0, 0]);
        expect(f.fetch.mock.calls.filter(c => c[2] === 'customer')).toHaveLength(0);
    });
});

describe('call limits of member windows', () => {
    const partners = Array.from({ length: 30 }, (_, i) => uuid(100 + i));
    const scattered: Membership = new Map(
        partners.map((id, i) => [
            unit(id, 'x0'),
            [{ from: `2026-12-${String(i + 2).padStart(2, '0')}`, to: null }],
        ]),
    );

    it('gives no figure at all past the sales call limit', async () => {
        const f = make('sales', partners, scattered);
        expect(new Set(await f.facts())).toEqual(new Set(['fact request too large']));
        expect(f.fetch).not.toHaveBeenCalled();
    });
});

describe('member days', () => {
    it('joins records that touch', () => {
        expect(
            mergeWindows([
                { from: '2026-12-10', to: null },
                { from: '2026-01-01', to: '2026-12-10' },
            ]),
        ).toEqual([{ from: '2026-01-01', to: null }]);
    });

    it.each([
        ['a first assignment', [[true, '12-15', null]], [['12-01', null]]],
        [
            'a transfer',
            [
                [false, '01-01', '12-15'],
                [true, '12-15', null],
            ],
            [['12-15', null]],
        ],
        [
            'a gap after a former holder',
            [
                [true, '12-20', null],
                [false, '01-01', '12-10'],
            ],
            [['12-10', null]],
        ],
        [
            'a return to the same territory',
            [
                [true, '01-01', '12-05'],
                [true, '12-20', null],
            ],
            [['01-01', null]],
        ],
        [
            'a gap another territory took first',
            [
                [false, '12-10', '12-20'],
                [true, '12-20', null],
            ],
            [['12-20', null]],
        ],
        ['a gap nobody of this territory ends', [[false, '12-15', null]], []],
    ] as const)('gives the unheld days to the next holder: %s', (_name, records, expected) => {
        const day = (d: string): string => `2026-${d}`;
        const rows = records.map(([own, from, to]) => ({
            own,
            from: day(from),
            to: to === null ? null : day(to),
        }));
        expect(claimedDays(rows, DECEMBER.from)).toEqual(
            expected.map(([from, to]) => ({ from: day(from), to })),
        );
    });

    it('cuts the all-lines slice and the subtracted range parts to the same days', () => {
        const rows = [
            { unit: unit(P1, 'c1'), productErpId: 'p', validFrom: '2026-12-10', validTo: null },
        ];
        const slices = splitSlices(
            'primary',
            [unit(P1, 'c1')],
            windowsByCustomer(rows, DECEMBER, 'UTC'),
            {
                manufacturerIds: [],
                productCategoryIds: [],
                customerGroupIds: [],
            },
        );
        const out = withMembership(slices, moved, DECEMBER, 'UTC');
        expect(slices.every(s => s.slice.customerIds?.[0] === 'c1')).toBe(true);
        expect(
            out.map(s => [
                s.kind,
                s.slice.validFrom?.toISOString(),
                s.slice.validTo?.toISOString(),
            ]),
        ).toEqual([
            ['all', '2026-12-01T00:00:00.000Z', '2026-12-15T00:00:00.000Z'],
            ['part', '2026-12-10T00:00:00.000Z', '2026-12-15T00:00:00.000Z'],
        ]);
    });
});
