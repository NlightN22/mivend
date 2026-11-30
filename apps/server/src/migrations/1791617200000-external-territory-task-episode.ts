import { MigrationInterface, QueryRunner } from 'typeorm';

// Episode state of the external task for counterparties without a territory (#433).
export class ExternalTerritoryTaskEpisode1791617200000 implements MigrationInterface {
    name = 'ExternalTerritoryTaskEpisode1791617200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_territory_task_episode" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "departmentErpId" character varying NOT NULL, "episode" integer NOT NULL, "businessKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "ackedHash" character varying, "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "lastSentAt" TIMESTAMP WITH TIME ZONE, "itemsTotal" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_1fb247eff14beb63d2710b9a5a3" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_f19908d2dcf5727202ae3b9d92" ON "external_territory_task_episode" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_territory_task_episode_dept" ON "external_territory_task_episode" ("departmentErpId", "episode")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_territory_task_episode_key" ON "external_territory_task_episode" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_territory_task_episode_sweep" ON "external_territory_task_episode" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_territory_task_episode"`);
    }
}
