import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// ADR-010: versioned compatibility and limit policies; additive, no data.
export class CommercialPolicies1791808100000 implements MigrationInterface {
    name = 'CommercialPolicies1791808100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_commercial_policy" START 1`);
        await run(
            `CREATE TABLE "commercial_policy" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "kind" character varying NOT NULL, "createdByUserId" integer, CONSTRAINT "PK_commercial_policy" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_dfc7593628982e58f19f6ed42d" ON "commercial_policy" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_commercial_policy_number" ON "commercial_policy" ("number")`,
        );
        await run(`CREATE INDEX "IDX_commercial_policy_kind" ON "commercial_policy" ("kind")`);
        await run(
            `CREATE TABLE "commercial_policy_version" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "policyId" integer NOT NULL, "version" integer NOT NULL, "revision" integer NOT NULL DEFAULT '1', "status" character varying NOT NULL DEFAULT 'draft', "name" character varying NOT NULL, "validFrom" date NOT NULL, "validTo" date NOT NULL, "precedence" integer NOT NULL DEFAULT '0', "scope" jsonb NOT NULL, "rules" jsonb NOT NULL, "publishedAt" TIMESTAMP, "publishedByUserId" integer, "retiredAt" TIMESTAMP, "retiredByUserId" integer, CONSTRAINT "PK_commercial_policy_version" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_6ae979ca9da4072e534393fa22" ON "commercial_policy_version" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_commercial_policy_version_number" ON "commercial_policy_version" ("policyId", "version")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_commercial_policy_version_draft" ON "commercial_policy_version" ("policyId") WHERE "status" = 'draft'`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_commercial_policy_version_published" ON "commercial_policy_version" ("policyId") WHERE "status" = 'published'`,
        );
        await run(
            `CREATE INDEX "IDX_commercial_policy_version_status" ON "commercial_policy_version" ("status", "validTo")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "commercial_policy_version"`);
        await queryRunner.query(`DROP TABLE "commercial_policy"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_commercial_policy"`);
    }
}
