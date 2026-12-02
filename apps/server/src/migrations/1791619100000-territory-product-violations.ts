import { MigrationInterface, QueryRunner } from 'typeorm';

// Product coverage violations found by the detection run when the ERP classification drifts from the materialized range (#446).
export class TerritoryProductViolations1791619100000 implements MigrationInterface {
    name = 'TerritoryProductViolations1791619100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_product_violation" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "type" character varying NOT NULL, "territoryId" integer NOT NULL, "otherTerritoryId" integer, "counterpartyId" integer, "productCount" integer NOT NULL, "dedupeKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "detectedAt" TIMESTAMP NOT NULL, "resolvedAt" TIMESTAMP, CONSTRAINT "PK_f41461ebc27ad0344abe917c503" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_47616bd21a3904168da309a5ad" ON "territory_product_violation" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_product_violation_open" ON "territory_product_violation" ("dedupeKey") WHERE "status" = 'open'`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_product_violation_status" ON "territory_product_violation" ("status", "detectedAt")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_product_violation_territory" ON "territory_product_violation" ("territoryId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_product_violation"`);
    }
}
