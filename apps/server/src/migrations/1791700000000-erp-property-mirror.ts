import { MigrationInterface, QueryRunner } from 'typeorm';

// #451: mirrors of the ERP property catalogs, the per-owner value sets and their relink queue;
// the name-keyed product_characteristic table (no readers) is dropped.
export class ErpPropertyMirror1791700000000 implements MigrationInterface {
    name = 'ErpPropertyMirror1791700000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "erp_property" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "entityId" character varying NOT NULL, "name" character varying NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "id" SERIAL NOT NULL, CONSTRAINT "PK_9dc15ed4f3897878f531deeff2d" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_8413ba8152ebb1ec9cafd3ddfe" ON "erp_property" ("entityId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "erp_property_value" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "entityId" character varying NOT NULL, "propertyId" character varying, "name" character varying NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "memberIds" jsonb, "id" SERIAL NOT NULL, CONSTRAINT "PK_0725408842342473a6d8d40a2d2" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_264d4dfcd9034741c9b24695a7" ON "erp_property_value" ("entityId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_b5c681273da796d1c251c11d4e" ON "erp_property_value" ("propertyId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "erp_property_value_set" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "ownerId" character varying NOT NULL, "ownerType" character varying, "rows" jsonb NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_befdac8a219f9fd12f3f268303b" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_c9f2fd044ba8d9e697b3bcafc2" ON "erp_property_value_set" ("ownerId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_erp_property_value_set_rows_gin" ON "erp_property_value_set" USING gin ("rows" jsonb_path_ops)`,
        );
        await queryRunner.query(
            `CREATE TABLE "erp_property_relink_queue" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "ownerId" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "attempts" integer NOT NULL DEFAULT '0', "nextAttemptAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, CONSTRAINT "PK_cb16dd01942f8273097d04b024d" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_482b9b2842a5836715fd78c6ca" ON "erp_property_relink_queue" ("ownerId")`,
        );
        await queryRunner.query(`DROP TABLE IF EXISTS "product_characteristic"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "erp_property_relink_queue"`);
        await queryRunner.query(`DROP TABLE "erp_property_value_set"`);
        await queryRunner.query(`DROP TABLE "erp_property_value"`);
        await queryRunner.query(`DROP TABLE "erp_property"`);
    }
}
