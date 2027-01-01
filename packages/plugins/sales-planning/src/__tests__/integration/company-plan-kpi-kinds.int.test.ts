import { describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import { CompanyAssignmentService } from '../../assignment/company-assignment.service';
import { CompanyGapService } from '../../gap/company-gap.service';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import { territory } from './company-assignment-kit';
import {
    company,
    createCompanyPlan,
    ctx,
    f,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';
import { approveAll } from './department-plan-fixture';
import { director } from './company-plan-scopes';

// Real Postgres: a company plan takes weight (grams) and count (partners) like money, and they flow to the heads.
useCompanyFixture();

const connection = () => createTestConnection(f.dataSource);
const scopes = { resolve: async () => f.scope } as never;
const assignments = (): CompanyAssignmentService =>
    new CompanyAssignmentService(connection(), scopes);

const kpiCodes = async (): Promise<{ weight: string; count: string }> => {
    const kpis = new SalesPlanKpiService(connection());
    const weight = await kpis.create(ctx, {
        name: 'Kilograms',
        unit: 'weight_kg',
        additive: true,
        factSource: 'sold-weight',
    });
    const count = await kpis.create(ctx, {
        name: 'Active base',
        unit: 'count',
        additive: false,
        countThresholdAmount: 500,
    });
    return { weight: weight.code, count: count.code };
};

const draft = async (): Promise<{ versionId: number; weight: string; count: string }> => {
    const { weight, count } = await kpiCodes();
    const planId = await createCompanyPlan({
        kpiCodes: ['turnover', weight, count],
        companyLines: [
            company('all-companies', 1000),
            company('all-companies', 5_000_001, weight),
            company('all-companies', 40, count),
        ],
    });
    return { versionId: await versionOf(planId), weight, count };
};

describe('company plan with weight and count KPIs', () => {
    it('stores grams and whole counts like money and freezes the units', async () => {
        const { versionId, weight, count } = await draft();
        const lines = await f.dataSource.query(
            `SELECT metric, amount::float8 AS amount FROM sales_plan_line WHERE "versionId" = $1 AND kind = 'company' ORDER BY metric`,
            [versionId],
        );
        expect(
            Object.fromEntries(
                lines.map((l: { metric: string; amount: number }) => [l.metric, l.amount]),
            ),
        ).toEqual({
            turnover: 1000,
            [weight]: 5_000_001,
            [count]: 40,
        });
        const [{ snapshot }] = await f.dataSource.query(
            `SELECT snapshot FROM sales_plan_version WHERE id = $1`,
            [versionId],
        );
        expect([snapshot.kpis[weight].unit, snapshot.kpis[count].unit]).toEqual([
            'weight_kg',
            'count',
        ]);
    });

    it('refuses a count above the limit and a line for a KPI the plan did not pick', async () => {
        const { weight, count } = await kpiCodes();
        await expect(
            createCompanyPlan({
                kpiCodes: [count],
                companyLines: [company('all-companies', 1_000_000_000, count)],
            }),
        ).rejects.toThrow(/at most/);
        await expect(
            createCompanyPlan({
                kpiCodes: [count],
                companyLines: [company('all-companies', 5, weight)],
            }),
        ).rejects.toThrow();
    });

    it('assigns whole numbers to heads, shows the remainder in the KPI unit and keeps the sums', async () => {
        const [a, b] = [await territory('A', '8'), await territory('B', '9')];
        const { versionId, weight, count } = await draft();
        const rows = await assignments().replace(ctx, versionId, [
            { territoryId: a, metric: weight, amount: 3_000_001 },
            { territoryId: b, metric: weight, amount: 2_000_000 },
            { territoryId: a, metric: count, amount: 25 },
            { territoryId: b, metric: count, amount: 14 },
        ]);
        expect(rows.map(r => [r.territoryName, r.metric, r.amount])).toEqual([
            ['A', count, 25],
            ['A', weight, 3_000_001],
            ['B', count, 14],
            ['B', weight, 2_000_000],
        ]);
        await expect(
            assignments().replace(ctx, versionId, [{ territoryId: a, metric: count, amount: 1.5 }]),
        ).rejects.toThrow(/Invalid amount/);
        await assignments().replace(
            ctx,
            versionId,
            rows.map(r => ({ ...r, territoryId: Number(r.territoryId) })),
        );
        f.scope = director();
        await f.write.submit(ctx, versionId);
        await approveAll(versionId);
        const gap = new CompanyGapService(connection(), scopes);
        const kpis = Object.fromEntries(
            (await gap.read(ctx, '2026-12')).kpis.map(k => [k.metric, k]),
        );
        expect([kpis[weight].unit, kpis[weight].assignedToHeads, kpis[weight].notAssigned]).toEqual(
            ['weight_kg', 5_000_001, 0],
        );
        expect([kpis[count].unit, kpis[count].assignedToHeads, kpis[count].notAssigned]).toEqual([
            'count',
            39,
            1,
        ]);
    });

    it('keeps one whole set when two writers replace the assignments of weight and count', async () => {
        const [a, b] = [await territory('A', '8'), await territory('B', '9')];
        const { versionId, weight, count } = await draft();
        const set = (x: number, y: number) => [
            { territoryId: a, metric: weight, amount: x },
            { territoryId: b, metric: count, amount: y },
        ];
        await Promise.all([
            assignments().replace(ctx, versionId, set(1, 2)),
            assignments().replace(ctx, versionId, set(3, 4)),
        ]);
        const rows = await f.dataSource.query(
            `SELECT metric, amount::float8 AS amount FROM sales_plan_company_assignment WHERE "versionId" = $1 ORDER BY metric`,
            [versionId],
        );
        const amounts = Object.fromEntries(
            rows.map((r: { metric: string; amount: number }) => [r.metric, r.amount]),
        );
        expect([`${amounts[weight]}/${amounts[count]}`]).toSatisfy((k: string[]) =>
            ['1/2', '3/4'].includes(k[0]),
        );
        expect(rows).toHaveLength(2);
    });
});
