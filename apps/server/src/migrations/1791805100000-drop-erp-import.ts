import { MigrationInterface, QueryRunner } from 'typeorm';

// #465: the REST intake is gone, so its run journal, the documents it wrote (source 'erp') and the document ERP id column go.
export class DropErpImport1791805100000 implements MigrationInterface {
    name = 'DropErpImport1791805100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "document" WHERE "source" = 'erp'`);
        await queryRunner.query(`DROP TABLE IF EXISTS "erp_import_run_error"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "erp_import_run"`);
        await queryRunner.query(`ALTER TABLE "document" DROP COLUMN IF EXISTS "erpId"`);
    }

    public async down(): Promise<void> {
        throw new Error('The dropped REST intake journal and ERP documents cannot be restored');
    }
}
