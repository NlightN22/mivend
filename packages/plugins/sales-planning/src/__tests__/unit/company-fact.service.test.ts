import { describe, expect, it, vi } from 'vitest';

import { ALL_COMPANIES } from '../../company-plan-rules';
import { CompanyFactService } from '../../company-fact.service';
import type { KpiFactSourceService } from '../../kpi-fact-source.service';
import type { Outcomes } from '../../kpi-fact-outcome';
import type { FactTable } from '../../sales-plan-fact-calc';
import type { PlanSnapshot } from '../../types';

const kpi = {
    name: 'Turnover',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: [],
};
const brandSet = {
    dimension: 'brand' as const,
    name: 'Brands',
    runs: [{ from: '2026-12', to: '2026-12', members: ['brand-1'] }],
};
const plan = { periodStart: '2026-12-01', periodEnd: '2026-12-31' };
const lines = [
    { id: 1, subjectId: 'org-1', kind: 'company' },
    { id: 2, subjectId: 'org-2', kind: 'company' },
];
const table = (values: Record<string, number>, over: Partial<FactTable> = {}): FactTable => ({
    values: new Map(Object.entries(values)),
    complete: true,
    currency: 'RUB',
    ...over,
});

const run = async (
    fetched: FactTable | null,
    snapshot: Partial<PlanSnapshot> = {},
    basis: 'orders' | 'sales' = 'orders',
    kpiOver: Record<string, unknown> = {},
): Promise<{ fetch: ReturnType<typeof vi.fn>; outcomes: Outcomes }> => {
    const fetch = vi.fn(async () => fetched);
    const service = new CompanyFactService({ fetch } as unknown as KpiFactSourceService);
    const outcomes = await service.read({} as never, {
        version: {
            basis,
            snapshot: { kpis: { turnover: { ...kpi, ...kpiOver } }, sets: {}, ...snapshot },
        } as never,
        plan: plan as never,
        code: 'turnover',
        lines: lines as never,
    });
    return { fetch, outcomes };
};

describe('fact of a company line', () => {
    it('is the sum over all organizations for the all-companies line', async () => {
        const fetch = vi.fn(async () => table({ 'org-1': 700, 'org-2': 300 }));
        const service = new CompanyFactService({ fetch } as unknown as KpiFactSourceService);
        const outcomes = await service.read({} as never, {
            version: { basis: 'sales', snapshot: { kpis: { turnover: kpi }, sets: {} } } as never,
            plan: plan as never,
            code: 'turnover',
            lines: [{ id: 7, subjectId: ALL_COMPANIES, kind: 'company' }] as never,
        });
        expect(outcomes(7)).toMatchObject({ fact: 1000, reason: null });
    });

    it('is the organization figure of the analytics answer, zero for a company with no sales', async () => {
        const { fetch, outcomes } = await run(table({ 'org-1': 700 }));
        expect(outcomes(1)).toMatchObject({ fact: 700, reason: null });
        expect(outcomes(2)).toMatchObject({ fact: 0, reason: null });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch.mock.calls[0].slice(1, 3)).toEqual(['orders', 'organization']);
    });

    it('adds up the segments of a KPI whose brand set changes inside the month', async () => {
        const fetch = vi
            .fn()
            .mockResolvedValueOnce(table({ 'org-1': 100 }))
            .mockResolvedValueOnce(table({ 'org-1': 50 }));
        const service = new CompanyFactService({ fetch } as unknown as KpiFactSourceService);
        const outcomes = await service.read({} as never, {
            version: {
                basis: 'orders',
                snapshot: {
                    kpis: { turnover: { ...kpi, filters: [{ setCode: 'brands' }] } },
                    sets: {
                        brands: {
                            ...brandSet,
                            runs: [
                                { from: '2026-12', to: '2026-12', members: ['brand-1'] },
                                { from: '2027-01', to: '2027-01', members: ['brand-2'] },
                            ],
                        },
                    },
                },
            } as never,
            plan: { periodStart: '2026-12-01', periodEnd: '2027-01-31' } as never,
            code: 'turnover',
            lines: lines as never,
        });
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(outcomes(1).fact).toBe(150);
    });

    it('reads a brand KPI on the sales basis with the brand as a filter, never the whole company', async () => {
        const { fetch, outcomes } = await run(
            table({ 'org-1': 40 }),
            { sets: { brands: brandSet } },
            'sales',
            { filters: [{ setCode: 'brands' }] },
        );
        expect(fetch.mock.calls[0][1]).toBe('sales');
        expect(fetch.mock.calls[0][4]).toMatchObject({ manufacturerIds: ['brand-1'] });
        expect(outcomes(1)).toMatchObject({ fact: 40, reason: null, linesWithoutVat: true });
    });

    it('is not available, with a reason, when the analytics service gives nothing', async () => {
        expect((await run(null)).outcomes(1)).toMatchObject({
            fact: null,
            reason: 'analytics unavailable',
        });
    });

    it('is not available when only some customers were visible or the currencies differ', async () => {
        const partial = (await run(table({ 'org-1': 1 }, { complete: false }))).outcomes(1);
        expect(partial).toMatchObject({ fact: null, reason: 'analytics unavailable' });
    });

    it('has no figure for a count or gross profit KPI and never reads the source for it', async () => {
        const counted = await run(table({}), {}, 'orders', { unit: 'count' });
        expect(counted.outcomes(1).reason).toBe('unsupported for a company line');
        const gross = await run(table({}), {}, 'sales', { factSource: 'gross-profit' });
        expect(gross.outcomes(1).reason).toBe('unsupported for a company line');
        const weight = await run(table({}), {}, 'sales', {
            unit: 'weight_kg',
            factSource: 'sold-weight',
        });
        expect(weight.outcomes(1).reason).toBe('unsupported for a company line');
        expect(counted.fetch).not.toHaveBeenCalled();
        expect(gross.fetch).not.toHaveBeenCalled();
        expect(weight.fetch).not.toHaveBeenCalled();
    });

    it('has no figure for a KPI whose frozen definition is missing', async () => {
        const service = new CompanyFactService({
            fetch: vi.fn(),
        } as unknown as KpiFactSourceService);
        const outcomes = await service.read({} as never, {
            version: { basis: 'orders', snapshot: { kpis: {}, sets: {} } } as never,
            plan: plan as never,
            code: 'turnover',
            lines: lines as never,
        });
        expect(outcomes(1).reason).toBe('no fact source');
    });
});
