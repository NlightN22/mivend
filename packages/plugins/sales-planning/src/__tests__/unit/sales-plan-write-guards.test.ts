import { describe, expect, it } from 'vitest';

import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';

const make = (scope: PlanScope): SalesPlanWriteService =>
    new SalesPlanWriteService(
        {} as never,
        {} as never,
        {} as never,
        { resolve: async () => scope } as never,
        { isVisible: async () => true } as never,
        {} as never,
    );

const args = {
    periodStart: new Date('2026-12-01'),
    periodEnd: new Date('2026-12-31'),
    departmentErpId: 'dept-9',
    basis: 'orders' as const,
};
const ctx = {} as never;

describe('create', () => {
    it('is closed to a manager, who only proposes', async () => {
        const write = make({
            kind: 'own',
            managerErpIds: new Set(['m']),
            departmentErpIds: null,
            administratorId: '1',
        });
        await expect(write.create(ctx, args)).rejects.toThrow();
    });

    it('is closed to a department head outside the own subtree', async () => {
        const write = make({
            kind: 'department',
            managerErpIds: new Set(),
            departmentErpIds: ['dept-1'],
            administratorId: '1',
        });
        await expect(write.create(ctx, args)).rejects.toThrow();
    });
});
