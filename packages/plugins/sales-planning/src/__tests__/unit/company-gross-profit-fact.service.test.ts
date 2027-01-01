import { QueryTooLargeError } from 'shared';
import { describe, expect, it, vi } from 'vitest';

import { CompanyGrossProfitFactService } from '../../company-gross-profit-fact.service';
import { SalesPlanFactService } from '../../sales-plan-fact.service';

const SNAPSHOT = { kpis: { gp: { unit: 'money', factSource: 'gross-profit' } } };
const VERSION = { basis: 'sales', snapshot: SNAPSHOT };
const PLAN = { periodStart: '2027-04-01', periodEnd: '2027-04-30' } as never;
const row = (territoryId: number, planId: number | null): object => ({
    territoryId,
    planId,
    versionId: planId,
});
const top = { id: 10, parentLineId: null, kind: 'department' };
type Figure = { fact: number | null; reason?: string; linesWithoutVat?: boolean };

function service(opts: {
    rows: object[];
    figures?: Record<number, Figure>;
    lines?: object[];
    snapshot?: object;
}): { svc: CompanyGrossProfitFactService; reader: ReturnType<typeof vi.fn> } {
    const reader = vi.fn(async (_v: unknown, _l: unknown, plan: { id: number }) => () => ({
        fact: null,
        reason: null,
        outside: null,
        ...opts.figures?.[plan.id],
    }));
    const repo = (): object => ({
        findOneByOrFail: async ({ id }: { id: number }) => ({
            id,
            snapshot: opts.snapshot ?? SNAPSHOT,
        }),
        find: async () => opts.lines ?? [top],
    });
    const svc = new CompanyGrossProfitFactService(
        { getRepository: repo } as never,
        { territoryRows: async () => opts.rows } as never,
    );
    return { svc, reader };
}

const run = (
    svc: CompanyGrossProfitFactService,
    reader: ReturnType<typeof vi.fn>,
    version: object = VERSION,
): ReturnType<CompanyGrossProfitFactService['read']> =>
    svc.read({} as never, { version: version as never, plan: PLAN, code: 'gp' }, reader as never);

describe('company gross profit fact', () => {
    it('sums the top-line facts of the territory plans in minor units', async () => {
        const { svc, reader } = service({
            rows: [row(1, 11), row(2, 12)],
            figures: { 11: { fact: 105000 }, 12: { fact: 42550, linesWithoutVat: true } },
        });
        expect((await run(svc, reader))(1)).toMatchObject({
            fact: 147550,
            reason: null,
            linesWithoutVat: true,
        });
    });

    it('says why when any territory has no plan, never a zero or a partial sum', async () => {
        const { svc, reader } = service({
            rows: [row(1, 11), row(2, null)],
            figures: { 11: { fact: 105000 } },
        });
        expect((await run(svc, reader))(1)).toMatchObject({
            fact: null,
            reason: 'territory without plan',
        });
    });

    it('reads one row per territory, so closed plans beside a live one are not added', async () => {
        const { svc, reader } = service({
            rows: [row(1, 11)],
            figures: { 11: { fact: 105000 } },
        });
        expect((await run(svc, reader))(1).fact).toBe(105000);
        expect(reader).toHaveBeenCalledTimes(1);
    });

    it('names a reason when the plan has no line or no KPI in its snapshot', async () => {
        const noLine = service({ rows: [row(1, 11)], lines: [] });
        expect((await run(noLine.svc, noLine.reader))(1).reason).toBe('territory without plan');
        const noKpi = service({ rows: [row(1, 11)], snapshot: { kpis: {} } });
        expect((await run(noKpi.svc, noKpi.reader))(1).reason).toBe('territory without plan');
    });

    it('carries the reason of a territory that cannot be read', async () => {
        const { svc, reader } = service({
            rows: [row(1, 11), row(2, 12)],
            figures: { 11: { fact: 1 }, 12: { fact: null, reason: 'unsupported filter' } },
        });
        expect((await run(svc, reader))(1)).toMatchObject({
            fact: null,
            reason: 'unsupported filter',
        });
    });

    it('has a fact on the sales basis only and needs the KPI in the snapshot', async () => {
        const { svc, reader } = service({ rows: [row(1, 11)] });
        expect((await run(svc, reader, { ...VERSION, basis: 'orders' }))(1).reason).toBe(
            'sales basis only',
        );
        expect((await run(svc, reader, { basis: 'sales', snapshot: { kpis: {} } }))(1).reason).toBe(
            'no fact source',
        );
        expect(reader).not.toHaveBeenCalled();
    });

    it('refuses a territory list over the ceiling as too large', async () => {
        const { svc, reader } = service({ rows: [] });
        (svc as never as { territories: { territoryRows: unknown } }).territories.territoryRows = vi
            .fn()
            .mockRejectedValue(new QueryTooLargeError(1));
        expect((await run(svc, reader))(1).reason).toBe('fact request too large');
    });

    it('says no plan when there is no territory at all', async () => {
        const { svc, reader } = service({ rows: [] });
        expect((await run(svc, reader))(1).reason).toBe('territory without plan');
    });
});

describe('gross profit company dispatch in the fact read', () => {
    it('sends a company line to the company service with a reader of the territory plan', async () => {
        const companyGross = {
            read: vi.fn(async () => () => ({ fact: 7, reason: null, outside: null })),
        };
        const none = {} as never;
        const svc = new SalesPlanFactService(
            none,
            none,
            none,
            none,
            none,
            none,
            none,
            none,
            none,
            none,
            undefined,
            undefined,
            undefined,
            companyGross as never,
        );
        const out = await svc.forKpi(
            {} as never,
            VERSION as never,
            'gp',
            [{ kind: 'company', id: 1 }] as never,
            PLAN,
            'UTC',
            true,
            { calls: 0 } as never,
        );
        expect(out(1).fact).toBe(7);
        expect(companyGross.read).toHaveBeenCalledTimes(1);
    });
});
