import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: the marketing activity (first slice, one discount mechanic) with its number sequence; additive.
export class MarketingActivity1791805530000 implements MigrationInterface {
    name = 'MarketingActivity1791805530000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_marketing_activity" START 1`);
        await run(
            `CREATE TABLE "marketing_activity" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "title" character varying(200) NOT NULL, "kind" character varying NOT NULL DEFAULT 'discount', "periodFrom" TIMESTAMP NOT NULL, "periodTo" TIMESTAMP NOT NULL, "scope" character varying NOT NULL, "grantRequestId" character varying NOT NULL, "registryEntryId" integer NOT NULL, "createdBy" character varying NOT NULL, "publishedToClient" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_marketing_activity" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_e73cde93c43876ce11ed6a6d95" ON "marketing_activity" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_marketing_activity_number" ON "marketing_activity" ("number")`,
        );
        await run(
            `CREATE INDEX "IDX_marketing_activity_grant_request" ON "marketing_activity" ("grantRequestId")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_marketing_activity_registry_entry" ON "marketing_activity" ("registryEntryId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "marketing_activity"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_marketing_activity"`);
    }
}
