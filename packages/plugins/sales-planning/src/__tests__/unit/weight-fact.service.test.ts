import { ContractConsumptionUnavailableError } from '@mivend/plugin-counterparty';
import { describe, expect, it, vi } from 'vitest';

import type { Outcomes } from '../../kpi-fact-outcome';
import { WeightFactService } from '../../weight-fact.service';

const PARTNER_A = 'a'.repeat(8) + '-0000-0000-0000-' + 'a'.repeat(12);
const PARTNER_B = 'b'.repeat(8) + '-0000-0000-0000-' + 'b'.repeat(12);
const line = (id: number, parentLineId: number | null, kind: string, subjectId: string): never =>
    ({ id, parentLineId, kind, subjectId, metric: 'kg' }) as never;
const LINES = [
    line(1, null, 'department', 'd'),
    line(2, 1, 'head', 'h'),
    line(3, 2, 'manager', 'm'),
    line(4, 3, 'partner', PARTNER_A),
    line(5, 3, 'partner', PARTNER_B),
];
const brandSet = {
    brand: {
        dimension: 'brand',
        name: 'Brands',
        runs: [{ from: '2027-04', to: '2027-04', members: ['zic'] }],
    },
};
const kpi = (filters: Array<{ setCode: string }> = [{ setCode: 'brand' }]): object => ({
    name: 'ZIC kg',
    unit: 'weight_kg',
    additive: true,
    factSource: 'sold-weight',
    definitionVersion: 1,
    filters,
});
const version = (
    basis = 'sales',
    sets: object = brandSet,
    filters?: Array<{ setCode: string }>,
): never => ({ basis, snapshot: { kpis: { kg: kpi(filters) }, sets } }) as never;
const plan = (territoryId: number | null = 7): never =>
    ({ territoryId, periodStart: '2027-04-01', periodEnd: '2027-04-30' }) as never;
const whole = new Map([
    [`${PARTNER_A}|cp-1`, [{ from: '2027-04-01', to: null }]],
    [`${PARTNER_A}|cp-2`, [{ from: '2027-04-01', to: null }]],
    [`${PARTNER_B}|cp-3`, [{ from: '2027-04-01', to: null }]],
]);

function service(opts: { rows?: unknown[]; read?: ReturnType<typeof vi.fn> } = {}): {
    svc: WeightFactService;
    read: ReturnType<typeof vi.fn>;
} {
    const read =
        opts.read ??
        vi.fn(async (_ctx: unknown, subjects: Array<{ key: string }>) => {
            const out = new Map();
            for (const s of subjects) {
                const a = s.key.startsWith(PARTNER_A);
                out.set(s.key, [
                    { weightKg: a ? '10.500' : '4.250', leftOut: { lines: a ? 2 : 0 } },
                ]);
            }
            return out;
        });
    const svc = new WeightFactService(
        {
            resolveGroups: async () => ({
                state: 'OK',
                productCategoryIds: [],
                customerGroupIds: [],
                empty: false,
            }),
        } as never,
        { read } as never,
        { rangesFor: async () => ({ rows: opts.rows ?? [], membership: whole }) } as never,
        { membership: async () => whole } as never,
    );
    return { svc, read };
}
const run = async (svc: WeightFactService, v = version(), p = plan()): Promise<Outcomes> =>
    svc.read({} as never, { version: v, plan: p, code: 'kg', lines: LINES }, { calls: 0 });

describe('weight fact', () => {
    it('reads kilograms per partner in grams and sums the levels above', async () => {
        const { svc, read } = service();
        const outcomes = await run(svc);
        expect(outcomes(4).fact).toBe(10500);
        expect(outcomes(5).fact).toBe(4250);
        expect([1, 2, 3].map(id => outcomes(id).fact)).toEqual([14750, 14750, 14750]);
        expect(outcomes(4).linesWithoutWeight).toBe(2);
        const subjects = read.mock.calls[0][1];
        expect(subjects.map((s: { manufacturerId: string }) => s.manufacturerId)).toEqual([
            'zic',
            'zic',
        ]);
        expect(subjects[0]).toMatchObject({
            counterpartyErpIds: ['cp-1', 'cp-2'],
            from: '2027-04-01',
        });
    });

    it('says no partners below for a line with no partner line under it, not an outage', async () => {
        const { svc } = service();
        const outcomes = await svc.read(
            {} as never,
            { version: version(), plan: plan(), code: 'kg', lines: LINES.slice(0, 2) },
            { calls: 0 },
        );
        expect(outcomes(2)).toMatchObject({ fact: null, reason: 'no partners below' });
    });

    it('has a fact on the sales basis of a territory plan only', async () => {
        expect((await run(service().svc, version('orders')))(4).reason).toBe('sales basis only');
        expect((await run(service().svc, version(), plan(null)))(4).reason).toBe(
            'unsupported for a plan without territory',
        );
    });

    it('gives no figure for a product range, a customer group filter, or a too large read', async () => {
        expect((await run(service({ rows: [{}] }).svc))(4).reason).toBe(
            'product range not counted',
        );
        const groupSets = {
            grp: {
                dimension: 'customerGroup',
                name: 'G',
                runs: [{ from: '2027-04', to: '2027-04', members: ['g1'] }],
            },
        };
        expect(
            (await run(service().svc, version('sales', groupSets, [{ setCode: 'grp' }])))(4).reason,
        ).toBe('unsupported filter');
        const failing = vi.fn(async () => {
            throw new ContractConsumptionUnavailableError('over the limit', true);
        });
        const outcome = (await run(service({ read: failing }).svc))(4);
        expect(outcome).toMatchObject({ fact: null, reason: 'fact request too large' });
    });

    it('says analytics unavailable for an outage, not a size problem', async () => {
        const down = vi.fn(async () => {
            throw new ContractConsumptionUnavailableError('UNAVAILABLE: no answer');
        });
        expect((await run(service({ read: down }).svc))(4)).toMatchObject({
            fact: null,
            reason: 'analytics unavailable',
        });
    });

    it('counts its calls in the shared budget and reads nothing above the limit', async () => {
        const many = {
            brand: {
                dimension: 'brand',
                name: 'Brands',
                runs: [
                    {
                        from: '2027-04',
                        to: '2027-04',
                        members: Array.from({ length: 250 }, (_, i) => `b${i}`),
                    },
                ],
            },
        };
        const { svc, read } = service();
        expect((await run(svc, version('sales', many)))(4)).toMatchObject({
            fact: null,
            reason: 'fact request too large',
        });
        expect(read).not.toHaveBeenCalled();
    });
});
