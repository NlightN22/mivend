import { ctx, f } from './distribution-plan-fixture';

export const NORTH = '1';
export const SOUTH = '2';
export const CLOSED = '3';
export const ADDITIONAL = '4';

export const dline = (
    territoryId: string,
    brandErpId: string,
    count: number,
    metric = 'partners',
): { territoryId: string; brandErpId: string; metric: string; count: number } => ({
    territoryId,
    brandErpId,
    metric,
    count,
});

export const createDistributionPlan = (
    over: Partial<Parameters<typeof f.write.create>[1]> = {},
): Promise<number> =>
    f.write.create(ctx, {
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-01-31'),
        modelId: String(f.modelId),
        basis: 'orders',
        kpiCodes: ['partners'],
        distributionLines: [dline(NORTH, 'brand-a', 5), dline(SOUTH, 'brand-a', 3)],
        ...over,
    });

export const versionOf = async (planId: number): Promise<number> =>
    Number(
        (
            await f.dataSource.query(
                'SELECT id FROM sales_plan_version WHERE "planId" = $1 ORDER BY id DESC',
                [planId],
            )
        )[0].id,
    );

export const lineIdOf = async (subject: string, versionId: number): Promise<number> =>
    Number(
        (
            await f.dataSource.query(
                `SELECT id FROM sales_plan_line WHERE "subjectId" = $1 AND "versionId" = $2`,
                [subject, versionId],
            )
        )[0].id,
    );

export const count = async (table: string): Promise<number> =>
    Number((await f.dataSource.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n);
