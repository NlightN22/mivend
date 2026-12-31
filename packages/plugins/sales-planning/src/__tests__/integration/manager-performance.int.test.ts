import { describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import { ManagerPerformanceService } from '../../manager-card/manager-performance.service';
import { ctx, f } from './company-plan-fixture';
import { useCompanyFixture } from './company-plan-fixture';
import { director, headTeam, manager, person } from './company-plan-scopes';
import { approveDepartment, departmentPlan } from './department-plan-fixture';

useCompanyFixture();

const factRows = (plan: number, fact: number | null) => ({
    fact: async (_c: unknown, versionId: number, _p: null, _m: boolean, lineIds: number[]) => ({
        versionId: String(versionId),
        basis: 'orders',
        rows: lineIds.map(id => ({
            lineId: String(id),
            plan,
            fact,
            unavailableReason: fact === null ? 'analytics unavailable' : null,
        })),
    }),
});

const service = (fact = factRows(600, 450)): ManagerPerformanceService =>
    new ManagerPerformanceService(
        createTestConnection(f.dataSource),
        f.linesService,
        fact as never,
    );

const withAdministrator = async (erpId: string): Promise<string> => {
    await f.dataSource.query(
        `CREATE TABLE IF NOT EXISTS "administrator" ("id" integer PRIMARY KEY, "deletedAt" timestamp, "customFieldsErpid" varchar(255))`,
    );
    await f.dataSource.query(
        `INSERT INTO "administrator" ("id", "customFieldsErpid") VALUES (9, $1) ON CONFLICT ("id") DO UPDATE SET "customFieldsErpid" = $1`,
        [erpId],
    );
    return '9';
};

const reader = { ...ctx, userHasPermissions: () => true } as unknown as typeof ctx;

describe('the manager card: plan against fact', () => {
    it('gives the manager line of an approved plan with plan, fact and the plan number', async () => {
        const administratorId = await withAdministrator('mgr-1');
        await approveDepartment(await departmentPlan('dept-1', 600));
        f.scope = director();
        const rows = await service().read(reader, administratorId, '2026-12');
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ metric: 'turnover', plan: 600, fact: 450, brands: [] });
        expect(rows[0].planNumber).toMatch(/^\d+$/);
    });

    it('keeps the fact empty, never zero, when analytics does not answer', async () => {
        const administratorId = await withAdministrator('mgr-1');
        await approveDepartment(await departmentPlan('dept-1', 600));
        f.scope = director();
        const [row] = await service(factRows(600, null)).read(reader, administratorId, '2026-12');
        expect([row.fact, row.unavailableReason]).toEqual([null, 'analytics unavailable']);
    });

    it('shows nothing for a draft plan, another month or a manager without lines', async () => {
        const administratorId = await withAdministrator('mgr-1');
        await departmentPlan('dept-1', 600);
        f.scope = director();
        expect(await service().read(reader, administratorId, '2026-12')).toEqual([]);
        await approveDepartment(await departmentPlan('dept-2', 600));
        f.scope = director();
        expect(await service().read(reader, administratorId, '2027-05')).toEqual([]);
        expect(await service().read(reader, await withAdministrator('mgr-zzz'), '2026-12')).toEqual(
            [],
        );
    });

    it('limits the caller to the lines of own scope', async () => {
        const administratorId = await withAdministrator('mgr-1');
        await approveDepartment(await departmentPlan('dept-1', 600));
        for (const who of [headTeam(), manager()]) {
            f.scope = who;
            expect(await service().read(reader, administratorId, '2026-12')).toHaveLength(1);
        }
        f.scope = person('team', '88', 'head-other', { 'mgr-other': '89' });
        expect(await service().read(reader, administratorId, '2026-12')).toEqual([]);
        f.scope = person('own', '77', 'marketer-1');
        expect(await service().read(reader, administratorId, '2026-12')).toEqual([]);
    });

    it('does not ask for the fact when the caller has no analytics right', async () => {
        const administratorId = await withAdministrator('mgr-1');
        await approveDepartment(await departmentPlan('dept-1', 600));
        f.scope = director();
        let asked: boolean | null = null;
        const spy = {
            fact: async (_c: unknown, _v: number, _p: null, may: boolean, ids: number[]) => {
                asked = may;
                return factRows(600, null).fact(_c, _v, _p, may, ids);
            },
        };
        const noAnalytics = { ...ctx, userHasPermissions: () => false } as unknown as typeof ctx;
        const [row] = await service(spy as never).read(noAnalytics, administratorId, '2026-12');
        expect(asked).toBe(false);
        expect(row.fact).toBeNull();
    });

    it('refuses a malformed month', async () => {
        await expect(service().read(reader, '1', '2026-13')).rejects.toThrow(/Invalid month/);
    });
});
