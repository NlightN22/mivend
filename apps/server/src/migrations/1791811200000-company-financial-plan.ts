import { MigrationInterface, QueryRunner } from 'typeorm';

const FINANCIAL_CODE = 'system-financial';

// P4.6: a company (financial) plan has no department and one plan per model and month; company lines are unique per version and KPI.
export class CompanyFinancialPlan1791811200000 implements MigrationInterface {
    name = 'CompanyFinancialPlan1791811200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string, params?: unknown[]): Promise<unknown> =>
            queryRunner.query(sql, params);
        await run(`ALTER TABLE "sales_plan" ALTER COLUMN "departmentErpId" DROP NOT NULL`);
        await run(
            `CREATE UNIQUE INDEX "IDX_sales_plan_company_period" ON "sales_plan" ("modelId", "periodStart", "periodEnd") WHERE "departmentErpId" IS NULL`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_sales_plan_line_company" ON "sales_plan_line" ("versionId", "subjectId", "metric") WHERE "kind" = 'company'`,
        );
        await run(
            `INSERT INTO "planning_model" ("uuid", "code", "kindId", "name", "granularity", "active", "system", "reserveAllowed", "compositionPolicy")
             SELECT gen_random_uuid(), $1, k.id, 'Financial plan', 'month', true, true, false, 'DYNAMIC' FROM "planning_model_kind" k WHERE k.code = 'financial'
             ON CONFLICT DO NOTHING`,
            [FINANCIAL_CODE],
        );
        await run(
            `INSERT INTO "planning_model_dimension" ("uuid", "modelId", "dimensionKindId", "position", "required")
             SELECT gen_random_uuid(), m.id, d.id, t.p - 1, t.r FROM unnest($2::text[], $3::bool[]) WITH ORDINALITY AS t(d, r, p)
             JOIN "planning_model" m ON m.code = $1 JOIN "planning_dimension_kind" d ON d.code = t.d
             ON CONFLICT DO NOTHING`,
            [FINANCIAL_CODE, ['month', 'company', 'brand'], [true, true, false]],
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string, params?: unknown[]): Promise<unknown> =>
            queryRunner.query(sql, params);
        await run(
            `DELETE FROM "planning_model_dimension" WHERE "modelId" IN (SELECT id FROM "planning_model" WHERE code = $1)`,
            [FINANCIAL_CODE],
        );
        await run(`DELETE FROM "planning_model" WHERE code = $1`, [FINANCIAL_CODE]);
        await run(`DROP INDEX "IDX_sales_plan_line_company"`);
        await run(`DROP INDEX "IDX_sales_plan_company_period"`);
        await run(`ALTER TABLE "sales_plan" ALTER COLUMN "departmentErpId" SET NOT NULL`);
    }
}
