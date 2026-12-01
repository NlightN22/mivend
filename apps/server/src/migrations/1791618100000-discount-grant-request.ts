import { MigrationInterface, QueryRunner } from 'typeorm';

// A customer discount grant filed in the approvals service, and its link from the registry entry (#437).
export class DiscountGrantRequest1791618100000 implements MigrationInterface {
    name = 'DiscountGrantRequest1791618100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "discount_grant_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "status" character varying NOT NULL DEFAULT 'submitted', "payload" jsonb NOT NULL, "ruleErpId" character varying NOT NULL, "initiatorErpId" character varying NOT NULL, "approvalId" character varying, "statusReason" character varying(1000), "decidedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_33b1236bcdeea9a822500d0cddf" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_01af93baa740e78ed4fd794bd7" ON "discount_grant_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_discount_grant_request_number" ON "discount_grant_request" ("number")`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD "grantRequestId" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD "ruleErpId" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_55b39864883d11cd44af461d99" ON "discount_registry_entry" ("grantRequestId")`,
        );
        await queryRunner.query(
            `UPDATE "discount_registry_entry" SET "ruleErpId" = 'portal-' || "approvalRequestId" WHERE "approvalRequestId" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_55b39864883d11cd44af461d99"`);
        await queryRunner.query(`ALTER TABLE "discount_registry_entry" DROP COLUMN "ruleErpId"`);
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN "grantRequestId"`,
        );
        await queryRunner.query(`DROP TABLE "discount_grant_request"`);
    }
}
