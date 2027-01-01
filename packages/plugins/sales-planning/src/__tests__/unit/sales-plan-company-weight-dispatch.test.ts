import { describe, expect, it, vi } from 'vitest';

import { SalesPlanFactService } from '../../sales-plan-fact.service';

const version = {
    basis: 'sales',
    snapshot: { kpis: { kg: { unit: 'weight_kg' } }, sets: {} },
} as never;

function service(weights: object, companyWeights: object): SalesPlanFactService {
    const none = {} as never;
    return new SalesPlanFactService(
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
        weights as never,
        companyWeights as never,
    );
}

describe('weight KPI dispatch in the fact read', () => {
    it('sends company lines to the company weight fact and other lines to the territory reader', async () => {
        const territory = vi.fn(async () => () => ({ fact: 1, reason: null, outside: null }));
        const company = vi.fn(async () => () => ({ fact: 2, reason: null, outside: null }));
        const svc = service({ read: territory }, { read: company });
        const read = { calls: 0 } as never;
        const run = (kind: string): ReturnType<SalesPlanFactService['forKpi']> =>
            svc.forKpi(
                {} as never,
                version,
                'kg',
                [{ kind, id: 1 }] as never,
                {} as never,
                'UTC',
                true,
                read,
            );
        expect((await run('company'))(1).fact).toBe(2);
        expect((await run('department'))(1).fact).toBe(1);
        expect(company).toHaveBeenCalledTimes(1);
        expect(territory).toHaveBeenCalledTimes(1);
    });
});
