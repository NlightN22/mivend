import { MigrationInterface, QueryRunner } from 'typeorm';

// Manual reservation terms are decided by the external approvals service (#357); the local role limit is gone.
export class ReservationTermApprovals1791701200000 implements MigrationInterface {
    name = 'ReservationTermApprovals1791701200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "reservation_term_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "orderId" character varying NOT NULL, "number" character varying NOT NULL, "kind" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'submitted', "version" integer NOT NULL DEFAULT '1', "requestedDays" integer NOT NULL, "totalDays" integer NOT NULL, "currentExpiresAt" TIMESTAMP, "targetExpiresAt" TIMESTAMP, "prepaid" boolean NOT NULL, "justification" text, "requestedByAdministratorId" character varying NOT NULL, "initiatorErpId" character varying NOT NULL, "statusReason" text, "failureCode" character varying, "applyOutcome" character varying, "approvalId" character varying, "decidedAt" TIMESTAMP, "id" SERIAL NOT NULL, CONSTRAINT "PK_63f89aee6db458d79ff8be9aa49" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_b550888eae28c04b7472b00830" ON "reservation_term_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_d6a465816d05ec1c08deef1fd1" ON "reservation_term_request" ("orderId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_29206bcc3739df6d75837ad49f" ON "reservation_term_request" ("number")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_reservation_term_request_open" ON "reservation_term_request" ("orderId") WHERE "status" = 'submitted'`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_reservation_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "termRequestId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, "cancelKey" uuid, "cancelRequestedAt" TIMESTAMP WITH TIME ZONE, "cancelNextRetryAt" TIMESTAMP WITH TIME ZONE, "cancelledAt" TIMESTAMP WITH TIME ZONE, "cancelRetryCount" integer NOT NULL DEFAULT '0', "cancelError" text, "id" SERIAL NOT NULL, CONSTRAINT "PK_7052507cb4dc5dcafd9743cbd75" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_9f9f3a80d1f06ce5360bc0cd45" ON "external_reservation_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_reservation_approval_request_term" ON "external_reservation_approval_request" ("termRequestId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_reservation_approval_request_approval_id" ON "external_reservation_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_reservation_approval_request_sweep" ON "external_reservation_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_reservation_approval_request_doc" ON "external_reservation_approval_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `DELETE FROM "check_policy" WHERE "checkCode" = 'manager.reservation-extension-days'`,
        );
        await queryRunner.query(`DROP TABLE "reservation_extension_limit"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "reservation_extension_limit" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "roleCode" character varying NOT NULL, "maxExtraDays" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_5631ff32db1423d7b5a68d1d46e" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_e79794830d54ab5b018c385ce1" ON "reservation_extension_limit" ("roleCode")`,
        );
        await queryRunner.query(`DROP TABLE "external_reservation_approval_request"`);
        await queryRunner.query(`DROP TABLE "reservation_term_request"`);
    }
}
