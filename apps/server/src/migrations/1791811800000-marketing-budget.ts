import { MigrationInterface, QueryRunner } from 'typeorm';

export class MarketingBudget1791811800000 implements MigrationInterface {
    name = 'MarketingBudget1791811800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "marketing_activity" ADD "budgetExhaustedAt" TIMESTAMP`,
        );
        await queryRunner.query(
            `CREATE TABLE "marketing_budget_consumption" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "activityId" integer NOT NULL, "orderId" integer NOT NULL, "amount" bigint NOT NULL, "status" character varying NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_marketing_budget_consumption" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_87b5785f7e0abed4d65e7d35f7" ON "marketing_budget_consumption" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_marketing_budget_consumption_key" ON "marketing_budget_consumption" ("activityId", "orderId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_marketing_budget_consumption_order" ON "marketing_budget_consumption" ("orderId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "marketing_budget_consumption"`);
        await queryRunner.query(`ALTER TABLE "marketing_activity" DROP COLUMN "budgetExhaustedAt"`);
    }
}
