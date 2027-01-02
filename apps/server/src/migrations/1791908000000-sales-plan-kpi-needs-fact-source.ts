import { MigrationInterface, QueryRunner } from 'typeorm';

// A KPI without a fact source is no longer valid: switch such definitions off. Frozen plan versions keep their snapshot.
export class SalesPlanKpiNeedsFactSource1791908000000 implements MigrationInterface {
    name = 'SalesPlanKpiNeedsFactSource1791908000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const rows: Array<{ code: string }> = await queryRunner.query(
            `UPDATE "sales_plan_metric" SET "active" = false, "definitionVersion" = "definitionVersion" + 1
             WHERE "factSource" IS NULL AND "active" = true RETURNING "code"`,
        );
        if (rows.length > 0) {
            console.warn(
                `KPIs without a fact source switched off: ${rows.map(row => row.code).join(', ')}`,
            );
        }
    }

    public async down(): Promise<void> {
        // A switched-off KPI is not switched back on: the set is not recorded.
    }
}
