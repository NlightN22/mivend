import { describe, expect, it } from 'vitest';

import { assertNoCompanyCount } from '../../company-plan-lines';

const kpis = { base: { unit: 'count' }, kg: { unit: 'weight_kg' } } as never;

describe('assertNoCompanyCount', () => {
    it('refuses a company line of a count KPI', () => {
        expect(() => assertNoCompanyCount(kpis, [{ kind: 'company', metric: 'base' }])).toThrow(
            /per channel/,
        );
    });

    it('lets a company line of a weight KPI and a department count line pass', () => {
        expect(() =>
            assertNoCompanyCount(kpis, [
                { kind: 'company', metric: 'kg' },
                { kind: 'department', metric: 'base' },
            ]),
        ).not.toThrow();
    });
});
