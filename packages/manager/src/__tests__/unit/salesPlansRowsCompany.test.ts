// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { toSalesPlanRows } from '../../components/sales-plans/salesPlansRows';
import { setLocale } from '../../i18n';
import type { SalesPlanListItem } from '../../api/salesPlans';

const item = (over: Record<string, unknown>): SalesPlanListItem =>
    ({
        id: '1',
        number: '0010000001',
        createdAt: '2026-12-01T00:00:00Z',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        departmentErpId: 'dept-1',
        departmentName: 'Sales',
        ownerName: null,
        latestVersion: { basis: 'orders', status: 'draft' },
        ...over,
    }) as unknown as SalesPlanListItem;

describe('sales plan rows of a plan without a department', () => {
    it('names the department when there is one and a company plan otherwise, in both languages', async () => {
        const [named, bare] = toSalesPlanRows([
            item({}),
            item({ departmentErpId: null, departmentName: null }),
        ]);
        expect(named.department).toBe('Sales');
        for (const [locale, label] of [
            ['en', 'Company plan'],
            ['ru', 'План компании'],
        ] as const) {
            await setLocale(locale);
            expect(
                toSalesPlanRows([item({ departmentErpId: null, departmentName: null })])[0]
                    .department,
            ).toBe(label);
        }
        expect(bare.department).not.toBe('');
        await setLocale('en');
        const [distribution] = toSalesPlanRows([
            item({ departmentErpId: null, departmentName: null, modelKindCode: 'distribution' }),
        ]);
        expect(distribution.department).toBe('Distribution plan');
    }, 30_000);
});
