import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: the marketing activity goal and budget; additive nullable columns.
export class MarketingActivityGoalBudget1791805560000 implements MigrationInterface {
    name = 'MarketingActivityGoalBudget1791805560000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "marketing_activity" ADD "goal" character varying(300)`,
        );
        await queryRunner.query(`ALTER TABLE "marketing_activity" ADD "budget" bigint`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "marketing_activity" DROP COLUMN "budget"`);
        await queryRunner.query(`ALTER TABLE "marketing_activity" DROP COLUMN "goal"`);
    }
}
