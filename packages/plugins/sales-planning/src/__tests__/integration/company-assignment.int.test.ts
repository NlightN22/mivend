import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { territory } from './company-assignment-kit';
import { createTestConnection } from 'shared';

import { CompanyAssignmentService } from '../../assignment/company-assignment.service';
import { CompanyGapService } from '../../gap/company-gap.service';
import {
    company,
    createCompanyPlan,
    ctx,
    f,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';
import { approveAll } from './department-plan-fixture';
import { director, headTeam, manager, person } from './company-plan-scopes';

useCompanyFixture();

const scopes = { resolve: async () => f.scope } as never;
const service = (): CompanyAssignmentService =>
    new CompanyAssignmentService(createTestConnection(f.dataSource), scopes);

const draftCompany = async (): Promise<number> => {
    f.scope = director();
    return versionOf(await createCompanyPlan({ companyLines: [company('all-companies', 1000)] }));
};
const approve = async (versionId: number): Promise<void> => {
    f.scope = director();
    await f.write.submit(ctx, versionId);
    await approveAll(versionId);
};
const item = (territoryId: number, amount: number) => ({ territoryId, metric: 'turnover', amount });

describe('company plan assignments to territory heads', () => {
    it('writes and replaces the assignments of a draft; the sum never blocks', async () => {
        const [a, b] = [await territory('A', '8'), await territory('B', '9')];
        const versionId = await draftCompany();
        await service().replace(ctx, versionId, [item(a, 700), item(b, 700)]);
        const rows = await service().replace(ctx, versionId, [item(a, 400)]);
        expect(rows.map(r => [r.territoryName, r.amount])).toEqual([['A', 400]]);
    });

    it('refuses other scopes, unknown territories and KPIs, and an approved version', async () => {
        const a = await territory('A', '8');
        const versionId = await draftCompany();
        f.scope = headTeam();
        await expect(service().replace(ctx, versionId, [item(a, 1)])).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        f.scope = director();
        await expect(service().replace(ctx, versionId, [item(9999, 1)])).rejects.toThrow(
            /territory/,
        );
        await expect(
            service().replace(ctx, versionId, [{ territoryId: a, metric: 'weight_kg', amount: 1 }]),
        ).rejects.toThrow(/KPI/);
        await approve(versionId);
        await expect(service().replace(ctx, versionId, [item(a, 1)])).rejects.toThrow(/draft/);
    });

    it('shows a head only the own territory, a peer nothing, the director everything', async () => {
        const [a, b] = [await territory('A', '8'), await territory('B', '9')];
        const versionId = await draftCompany();
        await service().replace(ctx, versionId, [item(a, 300), item(b, 200)]);
        await approve(versionId);
        const names = async (): Promise<string[]> =>
            (await service().read(ctx, '2026-12', null)).map(r => r.territoryName);
        f.scope = director();
        expect(await names()).toEqual(['A', 'B']);
        f.scope = headTeam();
        expect(await names()).toEqual(['A']);
        f.scope = manager();
        expect(await names()).toEqual(['B']);
        f.scope = person('own', '77', 'someone');
        expect(await names()).toEqual([]);
        await expect(service().read(ctx, '2026-12', versionId)).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });

    it('does not show a head the draft', async () => {
        const a = await territory('A', '8');
        const versionId = await draftCompany();
        await service().replace(ctx, versionId, [item(a, 300)]);
        f.scope = headTeam();
        expect(await service().read(ctx, '2026-12', null)).toEqual([]);
    });

    it('keeps one whole set when two writers replace the same draft', async () => {
        const [a, b, c] = [
            await territory('A', '8'),
            await territory('B', '9'),
            await territory('C', '7'),
        ];
        const versionId = await draftCompany();
        await Promise.all([
            service().replace(ctx, versionId, [item(a, 1), item(b, 2)]),
            service().replace(ctx, versionId, [item(c, 3), item(b, 4)]),
        ]);
        const rows = await keep(versionId);
        const key = rows
            .map(r => `${r.territoryId}=${r.amount}`)
            .sort()
            .join(',');
        expect(
            [`${a}=1,${b}=2`, `${b}=4,${c}=3`].map(k => k.split(',').sort().join(',')),
        ).toContain(key);
    });

    it('copies the assignments into the revision and counts them in the gap', async () => {
        const [a, b] = [await territory('A', '8'), await territory('B', '9')];
        const versionId = await draftCompany();
        await service().replace(ctx, versionId, [item(a, 300), item(b, 200)]);
        await approve(versionId);
        const gap = new CompanyGapService(createTestConnection(f.dataSource), scopes);
        const [kpi] = (await gap.read(ctx, '2026-12')).kpis;
        expect([kpi.assignedToHeads, kpi.notAssigned]).toEqual([500, 500]);
        const [{ planId }] = await f.dataSource.query(
            `SELECT "planId" FROM sales_plan_version WHERE id = $1`,
            [versionId],
        );
        const next = await f.plans.revise(ctx, Number(planId), 'new edition', '1');
        f.scope = director();
        const copied = await service().read(ctx, '2026-12', next.id as number);
        expect(copied.map(r => [r.territoryName, r.amount])).toEqual([
            ['A', 300],
            ['B', 200],
        ]);
    });
});

const keep = async (versionId: number) =>
    (await f.dataSource.query(
        `SELECT "territoryId"::int AS "territoryId", metric, amount::float8 AS amount FROM sales_plan_company_assignment WHERE "versionId" = $1`,
        [versionId],
    )) as Array<{ territoryId: number; metric: string; amount: number }>;
