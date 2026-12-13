import { describe, expect, it, vi, type Mock } from 'vitest';

import { GrossProfitFactService, type GrossProfitRead } from '../../gross-profit-fact.service';

const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';

const row = (id: string, profit: string | null, total: number, withCost: number): object => ({
    periodStart: null,
    dimensionId: id,
    currency: '643',
    revenueNet: '100.00',
    coveredRevenueNet: profit,
    cost: profit,
    grossProfit: profit,
    coverage: { linesTotal: total, linesWithCost: withCost, linesEstimated: 1 },
});

const line = (id: number, parent: number | null, kind: string, subjectId: string): object => ({
    id,
    parentLineId: parent,
    kind,
    subjectId,
});

interface Harness {
    service: GrossProfitFactService;
    query: Mock;
    read: (territory: boolean, lines: object[]) => GrossProfitRead;
}

function make(rows: object[], state = 'OK'): Harness {
    const query = vi.fn(async () => ({ state, rows, limitedToVisibleCustomers: false }));
    const slices = {
        resolveGroups: async () => ({
            state: 'OK',
            productCategoryIds: [],
            customerGroupIds: [],
            empty: false,
        }),
    };
    const service = new GrossProfitFactService({ query } as never, slices as never);
    const read = (territory: boolean, lines: object[]): GrossProfitRead => ({
        lines: lines as never,
        plans: [
            {
                segment: { from: '2026-12-01', to: '2026-12-31', members: {} },
                filters: {
                    manufacturerIds: [],
                    organizationIds: [],
                    groupFilters: [],
                    lineMode: false,
                    productRules: null,
                },
                selection: null,
                conditionWindows: null,
            },
        ],
        customerIds: [`${P1}|c1`, `${P2}|c2`],
        member: new Map([
            [`${P1}|c1`, [{ from: '2026-01-01', to: null }]],
            [`${P2}|c2`, [{ from: '2026-01-01', to: null }]],
        ]),
        territory,
        timeZone: 'UTC',
        budget: { remaining: 4, exceeded: false },
    });
    return { service, query, read };
}

const ctx = {} as never;

describe('GrossProfitFactService', () => {
    it('gives each partner its profit in minor units with its coverage, and sums a territory manager', async () => {
        const { service, query, read } = make([row('c1', '10.50', 4, 3), row('c2', '5.00', 2, 2)]);
        const outcome = await service.outcomes(
            ctx,
            read(true, [
                line(1, null, 'manager', 'm'),
                line(2, 1, 'partner', P1),
                line(3, 1, 'partner', P2),
            ]),
        );

        expect(outcome(2)).toMatchObject({
            fact: 1050,
            coverage: { linesTotal: 4, linesWithCost: 3 },
        });
        expect(outcome(1)).toMatchObject({
            fact: 1550,
            coverage: { linesTotal: 6, linesWithCost: 5 },
        });
        expect(query).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({ counterpartyIds: ['c1', 'c2'] }),
        );
    });

    it('never counts lines without a cost as zero: no cost at all is no fact', async () => {
        const { service, read } = make([row('c1', '0.00', 3, 0)]);
        const outcome = await service.outcomes(ctx, read(false, [line(2, null, 'partner', P1)]));

        expect(outcome(2)).toMatchObject({
            fact: null,
            reason: 'no cost',
            coverage: { linesTotal: 3, linesWithCost: 0 },
        });
    });

    it('gives no figure for a row outside the management currency', async () => {
        const { service, read } = make([row('c1', null, 3, 0)]);
        const outcome = await service.outcomes(ctx, read(false, [line(2, null, 'partner', P1)]));

        expect(outcome(2)).toMatchObject({ fact: null, reason: 'other currency' });
    });

    it('has no figure for manager lines of a plan without a territory', async () => {
        const { service, read } = make([row('c1', '1.00', 1, 1)]);
        const outcome = await service.outcomes(
            ctx,
            read(false, [line(1, null, 'manager', 'm'), line(2, 1, 'partner', P1)]),
        );

        expect(outcome(1)).toMatchObject({ fact: null, reason: 'manager level unavailable' });
        expect(outcome(2).fact).toBe(100);
    });

    it('reports an unanswered or too large call as no fact', async () => {
        const unavailable = make([], 'UNAVAILABLE');
        expect(
            (
                await unavailable.service.outcomes(
                    ctx,
                    unavailable.read(false, [line(2, null, 'partner', P1)]),
                )
            )(2),
        ).toMatchObject({ fact: null, reason: 'analytics unavailable' });
        const large = make([], 'TOO_LARGE');
        expect(
            (await large.service.outcomes(ctx, large.read(false, [line(2, null, 'partner', P1)])))(
                2,
            ),
        ).toMatchObject({ fact: null, reason: 'fact request too large' });
    });
});
