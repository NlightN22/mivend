import { MigrationInterface, QueryRunner } from 'typeorm';

// #452: property value sets keep only catalog rows of product owners; what was stored before is pruned,
// and the link patrol removes the facet links of owners whose set is gone.
export class ErpPropertySetPrune1791700100000 implements MigrationInterface {
    name = 'ErpPropertySetPrune1791700100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        // The ERP metadata path of the product catalog (a contract value).
        await queryRunner.query(
            `DELETE FROM "erp_property_value_set" WHERE "ownerType" IS NOT NULL AND "ownerType" <> 'Справочник.Номенклатура'`,
        );
        await queryRunner.query(
            `UPDATE "erp_property_value_set" SET "rows" = COALESCE((SELECT jsonb_agg(r) FROM jsonb_array_elements("rows") r WHERE r ? 'valueId'), '[]'::jsonb)`,
        );
        await queryRunner.query(`DELETE FROM "erp_property_value_set" WHERE "rows" = '[]'::jsonb`);
    }

    public async down(): Promise<void> {
        // Pruned rows are not restorable; a reseed of the stream refills what is needed.
    }
}
