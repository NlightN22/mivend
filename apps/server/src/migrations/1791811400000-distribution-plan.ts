import { MigrationInterface, QueryRunner } from 'typeorm';

const DISTRIBUTION_CODE = 'system-distribution';

// P4.5: one distribution line per territory, brand and KPI in a version; the null department and the one-plan-per-model-and-month index come from 1791811200000.
export class DistributionPlan1791811400000 implements MigrationInterface {
    name = 'DistributionPlan1791811400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string, params?: unknown[]): Promise<unknown> =>
            queryRunner.query(sql, params);
        await run(
            `CREATE UNIQUE INDEX "IDX_sales_plan_line_distribution" ON "sales_plan_line" ("versionId", "subjectId", "metric") WHERE "kind" = 'distribution'`,
        );
        await run(
            `INSERT INTO "planning_model" ("uuid", "code", "kindId", "name", "granularity", "active", "system", "reserveAllowed", "compositionPolicy")
             SELECT gen_random_uuid(), $1, k.id, 'Distribution plan', 'month', true, true, false, 'FIXED' FROM "planning_model_kind" k WHERE k.code = 'distribution'
             ON CONFLICT DO NOTHING`,
            [DISTRIBUTION_CODE],
        );
        await run(
            `INSERT INTO "planning_model_dimension" ("uuid", "modelId", "dimensionKindId", "position", "required")
             SELECT gen_random_uuid(), m.id, d.id, t.p - 1, t.r FROM unnest($2::text[], $3::bool[]) WITH ORDINALITY AS t(d, r, p)
             JOIN "planning_model" m ON m.code = $1 JOIN "planning_dimension_kind" d ON d.code = t.d
             ON CONFLICT DO NOTHING`,
            [DISTRIBUTION_CODE, ['month', 'territory', 'brand'], [true, true, true]],
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string, params?: unknown[]): Promise<unknown> =>
            queryRunner.query(sql, params);
        await run(
            `DELETE FROM "planning_model_dimension" WHERE "modelId" IN (SELECT id FROM "planning_model" WHERE code = $1)`,
            [DISTRIBUTION_CODE],
        );
        await run(`DELETE FROM "planning_model" WHERE code = $1`, [DISTRIBUTION_CODE]);
        await run(`DROP INDEX "IDX_sales_plan_line_distribution"`);
    }
}
