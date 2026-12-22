import { MigrationInterface, QueryRunner } from 'typeorm';

export class MarketingActivityRebateProgram1791846000000 implements MigrationInterface {
    name = 'MarketingActivityRebateProgram1791846000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "marketing_activity" ADD "rebateProgramUuid" uuid`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_marketing_activity_rebate_program" ON "marketing_activity" ("rebateProgramUuid") WHERE "rebateProgramUuid" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_marketing_activity_rebate_program"`);
        await queryRunner.query(`ALTER TABLE "marketing_activity" DROP COLUMN "rebateProgramUuid"`);
    }
}
