import { describe, expect, it } from 'vitest';

import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';

const scopeOf = (over: Partial<PlanScope>): PlanScope => ({
    kind: 'team',
    administratorId: '1',
    callerErpId: 'head-1',
    readErpIds: new Set(['head-1']),
    teamErpIds: new Set(['head-1']),
    teamAdministratorIds: ['1'],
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
        { teamDepartments: async () => ['dept-1'] } as never,
        { createIfCompany: async () => null } as never,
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
        const write = make(
            scopeOf({ kind: 'own', teamErpIds: new Set(), teamAdministratorIds: [] }),
        );
        await expect(write.create(ctx, { ...args, departmentErpId: 'dept-1' })).rejects.toThrow();
    });

    it('is closed to a head for a department outside the departments of the own team', async () => {
        await expect(
            make(scopeOf({})).create(ctx, { ...args, departmentErpId: 'dept-9' }),
        ).rejects.toThrow();
    });

    it('opens a territory plan only when the territory head is in the own team', async () => {
        const territories = {
            getUnscoped: async () => ({ departmentErpId: 'dept-9', headAdministratorId: '5' }),
        };
        const build = (team: string[]): SalesPlanWriteService =>
            Object.assign(make(scopeOf({ teamAdministratorIds: team })), { territories });
        await expect(
            build(['1']).create(ctx, { ...args, territoryId: '3' } as never),
        ).rejects.toThrow(/Forbidden|not allowed|forbidden/i);
    });

    it('asks to choose a department when the caller has none and names none', async () => {
        const write = make(
            scopeOf({ kind: 'all', teamErpIds: new Set(), teamAdministratorIds: [] }),
            null,
        );
        await expect(write.create(ctx, args)).rejects.toThrow(/Choose the department/);
    });
});

describe('canCreate', () => {
    const departments = (scope: PlanScope): SalesPlanDepartmentsService =>
        new SalesPlanDepartmentsService(
            {} as never,
            { resolve: async () => scope } as never,
            {} as never,
            {} as never,
            {} as never,
        );

    it('is true for a head with a reporting team with a department and for the company-wide scope, false for a manager or without the right', async () => {
        expect(await departments(scopeOf({})).canCreate(ctx, true)).toBe(true);
        expect(
            await departments(
                scopeOf({ kind: 'all', teamErpIds: new Set(), teamAdministratorIds: [] }),
            ).canCreate(ctx, true),
        ).toBe(true);
        expect(
            await departments(
                scopeOf({ kind: 'own', teamErpIds: new Set(), teamAdministratorIds: [] }),
            ).canCreate(ctx, true),
        ).toBe(false);
        expect(await departments(scopeOf({ teamErpIds: new Set() })).canCreate(ctx, true)).toBe(
            false,
        );
        expect(await departments(scopeOf({})).canCreate(ctx, false)).toBe(false);
    });
});

describe('canCreateCompany', () => {
    const departments = (scope: PlanScope): SalesPlanDepartmentsService =>
        new SalesPlanDepartmentsService(
            {} as never,
            { resolve: async () => scope } as never,
            {} as never,
            {} as never,
            {} as never,
        );

    it('is true only for the company-wide scope with the right to edit plans', async () => {
        const all = scopeOf({ kind: 'all', teamErpIds: new Set(), teamAdministratorIds: [] });
        expect(await departments(all).canCreateCompany(ctx, true)).toBe(true);
        expect(await departments(all).canCreateCompany(ctx, false)).toBe(false);
        expect(await departments(scopeOf({})).canCreateCompany(ctx, true)).toBe(false);
        expect(
            await departments(
                scopeOf({ kind: 'own', teamErpIds: new Set(), teamAdministratorIds: [] }),
            ).canCreateCompany(ctx, true),
        ).toBe(false);
    });
});
