import { MigrationInterface, QueryRunner } from 'typeorm';

// #453: number, string and boolean property rows of product owners, replaced per owner by the property-values handler.
export class ErpPropertyTypedValue1791700300000 implements MigrationInterface {
    name = 'ErpPropertyTypedValue1791700300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "erp_property_typed_value" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "ownerId" character varying NOT NULL, "propertyId" character varying NOT NULL, "kind" character varying NOT NULL, "valueKey" character varying NOT NULL, "textValue" text, "numberValue" numeric, "boolValue" boolean, "id" SERIAL NOT NULL, CONSTRAINT "CHK_erp_property_typed_value_kind" CHECK ("kind" IN ('text', 'number', 'boolean')), CONSTRAINT "PK_628400b082dfe4f8490091ba853" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_erp_property_typed_value_owner" ON "erp_property_typed_value" ("ownerId", "propertyId", "valueKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_erp_property_typed_value_number" ON "erp_property_typed_value" ("propertyId", "kind", "numberValue")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_erp_property_typed_value_text" ON "erp_property_typed_value" ("propertyId", lower("textValue")) WHERE "kind" = 'text'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "erp_property_typed_value"`);
    }
}
