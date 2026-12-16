import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

export class RebateGrowth1791810300000 implements MigrationInterface {
    name = 'RebateGrowth1791810300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" ADD "growth" jsonb`);
        await queryRunner.query(`ALTER TABLE "rebate_settlement" ADD "baseFigure" jsonb`);
        await queryRunner.query(
            `CREATE TABLE "rebate_growth_base" (${STAMPS}, "id" SERIAL NOT NULL, "agreementUuid" uuid NOT NULL, "periodFrom" date NOT NULL, "periodTo" date NOT NULL, "baseFrom" date NOT NULL, "baseTo" date NOT NULL, "baseAmount" bigint NOT NULL, "minimumBase" bigint, "effectiveBase" bigint NOT NULL, "basePeriod" character varying NOT NULL, "currency" character varying NOT NULL, "dataDate" TIMESTAMP NOT NULL, "source" character varying NOT NULL, CONSTRAINT "PK_rebate_growth_base" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_growth_base_interval" ON "rebate_growth_base" ("agreementUuid", "periodFrom", "periodTo")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_growth_base"`);
        await queryRunner.query(`ALTER TABLE "rebate_settlement" DROP COLUMN "baseFigure"`);
        await queryRunner.query(`ALTER TABLE "rebate_agreement" DROP COLUMN "growth"`);
    }
}
