import { MigrationInterface, QueryRunner } from 'typeorm';

// Slice sets get draft and approved states with approval in the approvals service (#466); existing sets stay usable.
export class SliceSetApproval1791702700000 implements MigrationInterface {
    name = 'SliceSetApproval1791702700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_slice_set_approval" START 1`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_slice_set" ADD "status" character varying NOT NULL DEFAULT 'draft'`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_slice_set" ADD "contentVersion" integer NOT NULL DEFAULT '1'`,
        );
        await queryRunner.query(`UPDATE "sales_slice_set" SET "status" = 'approved'`);
        await queryRunner.query(
            `CREATE TABLE "sales_slice_set_approval" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "number" character varying NOT NULL, "setId" integer NOT NULL, "revision" integer NOT NULL, "contentVersion" integer NOT NULL, "status" character varying NOT NULL, "initiatorAdministratorId" character varying NOT NULL, "decidedAt" TIMESTAMP, "decidedBy" character varying, "comment" text, "auto" boolean NOT NULL DEFAULT false, "id" SERIAL NOT NULL, CONSTRAINT "PK_9a475ac6c2971549f07da24f2ad" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_33ac8412019dd8ffa516032ed7" ON "sales_slice_set_approval" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_slice_set_approval_number" ON "sales_slice_set_approval" ("number")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_slice_set_approval_revision" ON "sales_slice_set_approval" ("setId", "revision")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_slice_set_approval_one_open" ON "sales_slice_set_approval" ("setId") WHERE "status" = 'pending'`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_slice_set_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "approvalRequestId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, "id" SERIAL NOT NULL, CONSTRAINT "PK_1e760f1c56061df54c9ed7dda84" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_643143a1b8e6035b00ce02a164" ON "external_slice_set_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_slice_set_request_approval_request" ON "external_slice_set_request" ("approvalRequestId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_slice_set_request_document" ON "external_slice_set_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_slice_set_request_sweep" ON "external_slice_set_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_slice_set_request_approval_id" ON "external_slice_set_request" ("approvalId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_slice_set_request"`);
        await queryRunner.query(`DROP TABLE "sales_slice_set_approval"`);
        await queryRunner.query(`ALTER TABLE "sales_slice_set" DROP COLUMN "contentVersion"`);
        await queryRunner.query(`ALTER TABLE "sales_slice_set" DROP COLUMN "status"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_slice_set_approval"`);
    }
}
