import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateAccrualReportNotice1791847000000 implements MigrationInterface {
    name = 'RebateAccrualReportNotice1791847000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "rebate_accrual_report_notice" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "agreementUuid" uuid NOT NULL, "month" character varying(7) NOT NULL, "recipients" integer NOT NULL, "sentAt" TIMESTAMP NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_rebate_accrual_report_notice" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_0a4fe54eb479cdb859d0e83b2c" ON "rebate_accrual_report_notice" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_accrual_report_notice_month" ON "rebate_accrual_report_notice" ("agreementUuid", "month")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_accrual_report_notice"`);
    }
}
