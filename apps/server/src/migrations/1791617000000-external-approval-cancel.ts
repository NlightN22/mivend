import { MigrationInterface, QueryRunner } from 'typeorm';

// The cancel call of an open approval: intent, own idempotency key and retry state on the request row (#436).
export class ExternalApprovalCancel1791617000000 implements MigrationInterface {
    name = 'ExternalApprovalCancel1791617000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "external_approval_request" ADD "cancelKey" uuid, ADD "cancelReason" text, ADD "cancelRequestedAt" TIMESTAMP WITH TIME ZONE, ADD "cancelNextRetryAt" TIMESTAMP WITH TIME ZONE, ADD "cancelRetryCount" integer NOT NULL DEFAULT 0, ADD "cancelError" text, ADD "cancelledAt" TIMESTAMP WITH TIME ZONE`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_approval_request_cancel" ON "external_approval_request" ("cancelNextRetryAt") WHERE "cancelKey" IS NOT NULL AND "cancelledAt" IS NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_external_approval_request_cancel"`);
        await queryRunner.query(
            `ALTER TABLE "external_approval_request" DROP COLUMN "cancelledAt", DROP COLUMN "cancelError", DROP COLUMN "cancelRetryCount", DROP COLUMN "cancelNextRetryAt", DROP COLUMN "cancelRequestedAt", DROP COLUMN "cancelReason", DROP COLUMN "cancelKey"`,
        );
    }
}
