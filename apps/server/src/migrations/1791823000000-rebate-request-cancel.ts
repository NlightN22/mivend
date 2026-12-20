import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLE = '"external_rebate_agreement_approval_request"';

export class RebateRequestCancel1791823000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE ${TABLE}
                ADD "cancelKey" uuid, ADD "cancelReason" character varying,
                ADD "cancelRequestedAt" TIMESTAMP WITH TIME ZONE, ADD "cancelledAt" TIMESTAMP WITH TIME ZONE,
                ADD "cancelNextRetryAt" TIMESTAMP WITH TIME ZONE,
                ADD "cancelRetryCount" integer NOT NULL DEFAULT 0, ADD "cancelError" text`,
        );
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE ${TABLE}
                DROP COLUMN "cancelError", DROP COLUMN "cancelRetryCount", DROP COLUMN "cancelNextRetryAt",
                DROP COLUMN "cancelledAt", DROP COLUMN "cancelRequestedAt", DROP COLUMN "cancelReason",
                DROP COLUMN "cancelKey"`,
        );
    }
}
