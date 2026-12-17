import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// P3.6: named, versioned product scopes shared by territories and plans; additive.
export class ProductScope1791811300000 implements MigrationInterface {
    name = 'ProductScope1791811300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_product_scope" START 1`);
        await run(
            `CREATE TABLE "product_scope" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "name" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'active', "createdByUserId" integer, CONSTRAINT "PK_product_scope" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_9f59037c53b424ea8de96bc3d9" ON "product_scope" ("uuid")`,
        );
        await run(`CREATE UNIQUE INDEX "IDX_product_scope_number" ON "product_scope" ("number")`);
        await run(`CREATE INDEX "IDX_product_scope_status" ON "product_scope" ("status")`);
        await run(
            `CREATE TABLE "product_scope_version" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "scopeId" integer NOT NULL, "version" integer NOT NULL, "state" character varying NOT NULL DEFAULT 'draft', "validFrom" date, "validTo" date, "rules" jsonb NOT NULL, "note" character varying, "createdByUserId" integer, "publishedAt" TIMESTAMP, "publishedByUserId" integer, "retiredAt" TIMESTAMP, "retiredByUserId" integer, CONSTRAINT "PK_product_scope_version" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_0e1a7ffc6ce896b0e3a831e561" ON "product_scope_version" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_product_scope_version_number" ON "product_scope_version" ("scopeId", "version")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_product_scope_version_draft" ON "product_scope_version" ("scopeId") WHERE "state" = 'draft'`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_product_scope_version_published" ON "product_scope_version" ("scopeId") WHERE "state" = 'published'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "product_scope_version"`);
        await queryRunner.query(`DROP TABLE "product_scope"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_product_scope"`);
    }
}
