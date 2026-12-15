import { MigrationInterface, QueryRunner } from 'typeorm';

export class MarketingLadder1791809100000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "discount_rule" ADD "parentRuleId" integer`);
        await queryRunner.query(
            `CREATE INDEX "IDX_discount_rule_parent" ON "discount_rule" ("parentRuleId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "marketing_activity" ADD "mechanics" jsonb NOT NULL DEFAULT '[]'`,
        );
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "marketing_activity" DROP COLUMN "mechanics"`);
        await queryRunner.query(`DROP INDEX "IDX_discount_rule_parent"`);
        await queryRunner.query(`ALTER TABLE "discount_rule" DROP COLUMN "parentRuleId"`);
    }
}
