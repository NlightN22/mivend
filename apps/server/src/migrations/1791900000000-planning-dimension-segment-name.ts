import { MigrationInterface, QueryRunner } from 'typeorm';

// Renames the seeded registry name of the sales segment dimension; a custom name is left alone.
export class PlanningDimensionSegmentName1791900000000 implements MigrationInterface {
    name = 'PlanningDimensionSegmentName1791900000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "planning_dimension_kind" SET "name" = 'Sales segment' WHERE "code" = 'channel' AND "name" = 'Sales channel'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "planning_dimension_kind" SET "name" = 'Sales channel' WHERE "code" = 'channel' AND "name" = 'Sales segment'`,
        );
    }
}
