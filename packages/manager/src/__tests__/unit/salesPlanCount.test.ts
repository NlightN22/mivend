import { describe, expect, it } from 'vitest';

import { draftOf, kpiInput, type SalesPlanKpi } from '../../api/salesPlanKpis';
import { buildFrozenCustomerColumns } from '../../components/sales-plans/salesPlanFrozenColumns';
import en from '../../i18n/en/salesPlanCount';
import ru from '../../i18n/ru/salesPlanCount';
import { exceedsBase, parseCount, plannedCoverage } from '../../utils/salesPlanCount';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('counts in plans', () => {
    it('takes whole numbers of at most nine digits, never decimals', () => {
        expect(parseCount('1 200')).toBe(1200);
        for (const text of ['1,5', '1.00', '-1', '1000000000', '']) {
            expect(parseCount(text)).toBeNull();
        }
    });

    it('computes the planned coverage and warns above the total base', () => {
        expect(plannedCoverage(1, 4)).toBe('25%');
        expect(plannedCoverage(1, 0)).toBeNull();
        const line = { amount: 3, targetAmount: 3, proposalAmount: null };
        expect(exceedsBase(line, 3)).toBe(false);
        expect(exceedsBase({ ...line, targetAmount: 4 }, 3)).toBe(true);
        expect(exceedsBase(line, null)).toBe(false);
    });

    it('sends a count KPI as never additive with its threshold in minor units', () => {
        const draft = draftOf({
            code: 'acb',
            name: 'Base',
            unit: 'count',
            additive: false,
            factSource: 'activeUnits',
            count: { thresholdAmount: 150000 },
            filters: [],
            validFrom: null,
            validTo: null,
        } as unknown as SalesPlanKpi);
        expect(kpiInput({ ...draft, additive: true })).toMatchObject({
            unit: 'count',
            additive: false,
            factSource: 'activeUnits',
            countThresholdAmount: 150000,
        });
        expect(kpiInput({ ...draft, threshold: ' ' }).countThresholdAmount).toBeNull();
    });

    it('lists the total base without figures per customer', () => {
        expect(buildFrozenCustomerColumns(false, true).map(c => c.field)).toEqual([
            'customer',
            'membership',
        ]);
    });

    it('has the same keys in en and ru', () => {
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});
