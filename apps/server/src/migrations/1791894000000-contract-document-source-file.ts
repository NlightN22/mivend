import { MigrationInterface, QueryRunner } from 'typeorm';

// The contract file a registration sheet was issued for (#548 C); additive, one sheet per file.
export class ContractDocumentSourceFile1791894000000 implements MigrationInterface {
    name = 'ContractDocumentSourceFile1791894000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract_document" ADD COLUMN IF NOT EXISTS "sourceFileUuid" uuid`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_contract_document_source_file" ON "contract_document" ("sourceFileUuid") WHERE "sourceFileUuid" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contract_document_source_file"`);
        await queryRunner.query(`ALTER TABLE "contract_document" DROP COLUMN "sourceFileUuid"`);
    }
}
