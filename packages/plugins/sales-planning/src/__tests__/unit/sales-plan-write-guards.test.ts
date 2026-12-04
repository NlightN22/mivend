import { describe, expect, it } from 'vitest';

import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';

const scopeOf = (over: Partial<PlanScope>): PlanScope => ({
    kind: 'department',
    administratorId: '1',
    callerErpId: 'head-1',
    readErpIds: new Set(['head-1']),
    departmentErpIds: ['dept-1'],
    rootDepartmentErpId: 'dept-1',
    ...over,
});

const make = (scope: PlanScope, ownDepartment: string | null = 'dept-1'): SalesPlanWriteService =>
    new SalesPlanWriteService(
        {} as never,
        {} as never,
        {} as never,
        { resolve: async () => scope } as never,
        { isVisible: async () => true } as never,
        { getOwnDepartmentId: async () => ownDepartment } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
    );

const args = {
    periodStart: new Date('2026-12-01'),
    periodEnd: new Date('2026-12-31'),
    basis: 'orders' as const,
    kpiCodes: ['turnover'],
};
const ctx = {} as never;

describe('create', () => {
    it('is closed to a manager', async () => {
        const write = make(scopeOf({ kind: 'own', departmentErpIds: null }));
        await expect(write.create(ctx, { ...args, departmentErpId: 'dept-1' })).rejects.toThrow();
    });

    it('is closed to a department head outside the own subtree', async () => {
        await expect(
            make(scopeOf({})).create(ctx, { ...args, departmentErpId: 'dept-9' }),
        ).rejects.toThrow();
    });

    it('asks to choose a department when the caller has none and names none', async () => {
        const write = make(scopeOf({ kind: 'all', departmentErpIds: null }), null);
        await expect(write.create(ctx, args)).rejects.toThrow(/Choose the department/);
    });
});

describe('canCreate', () => {
    const departments = (scope: PlanScope): SalesPlanDepartmentsService =>
        new SalesPlanDepartmentsService(
            {} as never,
            { resolve: async () => scope } as never,
            {} as never,
        );

    it('is true for a department head with a department and for the company-wide scope, false for a manager or without the right', async () => {
        expect(await departments(scopeOf({})).canCreate(ctx, true)).toBe(true);
        expect(
            await departments(scopeOf({ kind: 'all', departmentErpIds: null })).canCreate(
                ctx,
                true,
            ),
        ).toBe(true);
        expect(
            await departments(scopeOf({ kind: 'own', departmentErpIds: null })).canCreate(
                ctx,
                true,
            ),
        ).toBe(false);
        expect(await departments(scopeOf({ departmentErpIds: [] })).canCreate(ctx, true)).toBe(
            false,
        );
        expect(await departments(scopeOf({})).canCreate(ctx, false)).toBe(false);
    });
});
