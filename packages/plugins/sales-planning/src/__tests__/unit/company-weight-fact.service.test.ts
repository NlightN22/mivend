import { QueryTooLargeError } from 'shared';
import { describe, expect, it, vi } from 'vitest';

import { CompanyWeightFactService } from '../../company-weight-fact.service';

const SNAPSHOT = { kpis: { kg: { unit: 'weight_kg' } } };
const VERSION = { basis: 'sales', snapshot: SNAPSHOT };
const PLAN = { periodStart: '2027-04-01', periodEnd: '2027-04-30' } as never;
const LINES = [{ id: 1, kind: 'company', subjectId: 'all-companies' }] as never;
const row = (territoryId: number, planId: number | null): object => ({
    territoryId,
    planId,
    versionId: planId,
});
const top = { id: 10, parentLineId: null, kind: 'department' };

function service(opts: {
    rows: object[];
    figures?: Record<number, { fact: number | null; reason?: string; linesWithoutWeight?: number }>;
    lines?: object[];
}): { svc: CompanyWeightFactService; weights: ReturnType<typeof vi.fn> } {
    const weights = vi.fn(async (_c: unknown, input: { plan: { id: number } }) => () => ({
        fact: null,
        reason: null,
        outside: null,
        ...opts.figures?.[input.plan.id],
    }));
    const repo = (): object => ({
        findOneByOrFail: async ({ id }: { id: number }) => ({ id, snapshot: SNAPSHOT }),
        find: async () => opts.lines ?? [top],
    });
    const svc = new CompanyWeightFactService(
        { getRepository: repo } as never,
        { read: weights } as never,
    );
    vi.spyOn(svc, 'territoryRows').mockResolvedValue(opts.rows as never);
    return { svc, weights };
}

const run = (
    svc: CompanyWeightFactService,
    version: object = VERSION,
    calls = 0,
): ReturnType<CompanyWeightFactService['read']> =>
    svc.read(
        {} as never,
        { version: version as never, plan: PLAN, code: 'kg', lines: LINES },
        { calls },
    );

describe('company weight fact', () => {
    it('sums the top-line facts of the territory plans and the lines without weight', async () => {
        const { svc } = service({
            rows: [row(1, 11), row(2, 12)],
            figures: {
                11: { fact: 10500, linesWithoutWeight: 2 },
                12: { fact: 4250, linesWithoutWeight: 1 },
            },
        });
        expect((await run(svc))(1)).toMatchObject({
            fact: 14750,
            reason: null,
            linesWithoutWeight: 3,
        });
    });

    it('says why when a territory has no plan, never a zero or a partial sum', async () => {
        const { svc } = service({
            rows: [row(1, 11), row(2, null)],
            figures: { 11: { fact: 10500 } },
        });
        expect((await run(svc))(1)).toMatchObject({
            fact: null,
            reason: 'territory without plan',
        });
    });

    it('says the same when the territory plan has no line of the KPI', async () => {
        const { svc } = service({ rows: [row(1, 11)], lines: [] });
        expect((await run(svc))(1).reason).toBe('territory without plan');
    });

    it('carries the reason of a territory that cannot be read, including a cap', async () => {
        const { svc } = service({
            rows: [row(1, 11), row(2, 12)],
            figures: {
                11: { fact: 10500 },
                12: { fact: null, reason: 'fact request too large' },
            },
        });
        expect((await run(svc))(1)).toMatchObject({
            fact: null,
            reason: 'fact request too large',
        });
    });

    it('shares one call counter over the territories', async () => {
        const { svc, weights } = service({
            rows: [row(1, 11), row(2, 12)],
            figures: { 11: { fact: 1 }, 12: { fact: 2 } },
        });
        await run(svc);
        const counters = weights.mock.calls.map(c => c[2]);
        expect(counters[0]).toBe(counters[1]);
    });

    it('has a fact on the sales basis only', async () => {
        const { svc, weights } = service({ rows: [row(1, 11)] });
        expect((await run(svc, { ...VERSION, basis: 'orders' }))(1).reason).toBe(
            'sales basis only',
        );
        expect(weights).not.toHaveBeenCalled();
    });

    it('refuses a territory list over the ceiling as too large', async () => {
        const { svc } = service({ rows: [] });
        vi.spyOn(svc, 'territoryRows').mockRejectedValue(new QueryTooLargeError(1));
        expect((await run(svc))(1).reason).toBe('fact request too large');
    });

    it('says no plan when there is no territory at all', async () => {
        const { svc } = service({ rows: [] });
        expect((await run(svc))(1).reason).toBe('territory without plan');
    });
});
