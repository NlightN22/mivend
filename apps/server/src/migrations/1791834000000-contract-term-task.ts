import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractTermTask1791834000000 implements MigrationInterface {
    name = 'ContractTermTask1791834000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_contract_term_task" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "contractUuid" uuid NOT NULL, "contractId" integer NOT NULL, "kind" character varying NOT NULL, "endDate" date NOT NULL, "ownerErpId" character varying NOT NULL, "businessKey" character varying NOT NULL, "contentKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "plannerRequeues" integer NOT NULL DEFAULT '0', "lastSentAt" TIMESTAMP WITH TIME ZONE, "id" SERIAL NOT NULL, CONSTRAINT "PK_237da3bce616859d56299d297de" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_be15205e3be62715b3a43b606c" ON "external_contract_term_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_contract_term_task_sweep" ON "external_contract_term_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_contract_term_task_contract" ON "external_contract_term_task" ("contractUuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_contract_term_task_key" ON "external_contract_term_task" ("businessKey")`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD "customFieldsContractreminderdays" text`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_contract_term_task"`);
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN "customFieldsContractreminderdays"`,
        );
    }
}
