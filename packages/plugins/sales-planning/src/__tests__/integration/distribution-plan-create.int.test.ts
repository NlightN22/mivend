import { describe, expect, it } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';

import { ctx, f, useDistributionFixture } from './distribution-plan-fixture';
import {
    ADDITIONAL,
    CLOSED,
    NORTH,
    SOUTH,
    count,
    createDistributionPlan,
    dline,
    versionOf,
} from './distribution-plan-kit';
import { head } from './distribution-plan-scopes';

type SavedLine = Parameters<typeof f.write.saveLines>[2][number];

useDistributionFixture();

describe('creating a distribution plan', () => {
    it('stores territory and brand lines under a plan without a department, on the distribution model', async () => {
        const planId = await createDistributionPlan();
        const [plan] = await f.dataSource.query(
            'SELECT "departmentErpId", "modelId", "territoryId", "ownerAdministratorId" FROM sales_plan WHERE id = $1',
            [planId],
        );
        expect(plan).toEqual({
            departmentErpId: null,
            modelId: f.modelId,
            territoryId: null,
            ownerAdministratorId: '1',
        });
        const lines = await f.linesService.lines(
            ctx,
            await versionOf(planId),
            'partners',
            null,
            {},
            true,
        );
        expect(
            lines.map(l => [l.kind, l.subjectId, l.subjectName, l.territoryId, l.brandErpId]),
        ).toEqual([
            ['distribution', '1:brand-a', 'North / Alpha', '1', 'brand-a'],
            ['distribution', '2:brand-a', 'South / Alpha', '2', 'brand-a'],
        ]);
        expect(lines.map(l => [l.amount, l.targetAmount, l.canAddChildren, l.totalBase])).toEqual([
            [5, 5, false, null],
            [3, 3, false, null],
        ]);
        expect(await f.read.plan(ctx, planId, true)).toMatchObject({
            departmentErpId: null,
            departmentName: null,
            modelKindCode: 'distribution',
            modelGranularity: 'month',
        });
    });

    it('refuses a territory that is unknown, inactive or not primary, and a brand that is unknown or inactive', async () => {
        const bad = (territoryId: string, brand = 'brand-a'): Promise<number> =>
            createDistributionPlan({ distributionLines: [dline(territoryId, brand, 1)] });
        await expect(bad('99')).rejects.toThrow(/Unknown or inactive territory 99/);
        await expect(bad(CLOSED)).rejects.toThrow(/Unknown or inactive territory 3/);
        await expect(bad(ADDITIONAL)).rejects.toThrow(/Unknown or inactive territory 4/);
        await expect(bad(NORTH, 'brand-x')).rejects.toThrow(/Unknown brand brand-x/);
        await expect(bad(NORTH, 'brand-off')).rejects.toThrow(/Unknown brand brand-off/);
        expect(await count('sales_plan')).toBe(0);
    });

    it('refuses a KPI that is not a count of partners, a repeated line and a bad count', async () => {
        await expect(createDistributionPlan({ kpiCodes: ['turnover'] })).rejects.toThrow(
            /cannot be used in a distribution plan/,
        );
        await expect(
            createDistributionPlan({
                kpiCodes: ['points'],
                distributionLines: [dline(NORTH, 'brand-a', 1, 'points')],
            }),
        ).rejects.toThrow(/count KPI of partners/);
        await expect(
            createDistributionPlan({
                distributionLines: [dline(NORTH, 'brand-a', 1), dline(NORTH, 'brand-a', 2)],
            }),
        ).rejects.toThrow(/repeats a sibling/);
        await expect(
            createDistributionPlan({ distributionLines: [dline(NORTH, 'brand-a', 1, 'turnover')] }),
        ).rejects.toThrow();
        for (const bad of [-1, 1.5, 1_000_000_000]) {
            await expect(
                createDistributionPlan({ distributionLines: [dline(NORTH, 'brand-a', bad)] }),
            ).rejects.toThrow(UserInputError);
        }
        expect(await count('sales_plan')).toBe(0);
    });

    it('refuses a period that is not one month, a department, a parent plan and a caller below the company-wide scope', async () => {
        await expect(createDistributionPlan({ periodEnd: new Date('2026-02-28') })).rejects.toThrow(
            /exactly one calendar month/,
        );
        await expect(createDistributionPlan({ departmentErpId: 'dept-1' })).rejects.toThrow(
            /no department/,
        );
        await expect(createDistributionPlan({ territoryId: NORTH })).rejects.toThrow(
            /no territory plan or parent plan/,
        );
        f.scope = head([NORTH]);
        await expect(createDistributionPlan()).rejects.toThrow(ForbiddenError);
        expect(await count('sales_plan')).toBe(0);
    });

    it('keeps the kinds of models apart', async () => {
        const [territoryModel] = await f.dataSource.query(
            `SELECT id FROM planning_model WHERE code = 'system-territory'`,
        );
        await expect(
            createDistributionPlan({ modelId: String(territoryModel.id) }),
        ).rejects.toThrow(/belong to a plan of a distribution model/);
        await expect(createDistributionPlan({ modelId: null })).rejects.toThrow(
            /belong to a plan of a distribution model/,
        );
        await expect(
            f.write.create(ctx, {
                periodStart: new Date('2026-01-01'),
                periodEnd: new Date('2026-01-31'),
                modelId: String(f.modelId),
                departmentErpId: null,
                basis: 'orders',
                kpiCodes: ['partners'],
            }),
        ).resolves.toBeGreaterThan(0);
    });

    it('allows one plan per model and month: the second is refused, even when two arrive together', async () => {
        const results = await Promise.allSettled([
            createDistributionPlan(),
            createDistributionPlan(),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(failed.reason.message).toMatch(/already has a plan for this month/);
        expect(
            await createDistributionPlan({
                periodStart: new Date('2026-02-01'),
                periodEnd: new Date('2026-02-28'),
            }),
        ).toBeGreaterThan(0);
        expect(await count('sales_plan')).toBe(2);
    });

    it('refuses a duplicate line in one version at the database too', async () => {
        const planId = await createDistributionPlan();
        await expect(
            f.dataSource.query(
                `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount) VALUES ($1, 'distribution', '1:brand-a', 'partners', 1, 1)`,
                [await versionOf(planId)],
            ),
        ).rejects.toMatchObject({ code: '23505' });
    });

    it('replaces the lines of a draft after the same checks and never takes another kind of line', async () => {
        const planId = await createDistributionPlan();
        const versionId = await versionOf(planId);
        const line = (kind: string, subjectId: string, key: string): SavedLine => ({
            key,
            kind: kind as 'distribution',
            subjectId,
            metric: 'partners',
            targetAmount: 2,
            amount: 2,
        });
        await f.write.saveLines(ctx, versionId, [line('distribution', `${SOUTH}:brand-b`, 'a')]);
        const rows = await f.dataSource.query(
            'SELECT "subjectId" FROM sales_plan_line WHERE "versionId" = $1',
            [versionId],
        );
        expect(rows).toEqual([{ subjectId: '2:brand-b' }]);
        await expect(
            f.write.saveLines(ctx, versionId, [line('distribution', `${CLOSED}:brand-a`, 'a')]),
        ).rejects.toThrow(/Unknown or inactive territory/);
        await expect(
            f.write.saveLines(ctx, versionId, [line('department', 'dept-1', 'a')]),
        ).rejects.toThrow(/distribution lines only/);
    });
});
