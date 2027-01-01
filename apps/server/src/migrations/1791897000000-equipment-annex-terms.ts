import { MigrationInterface, QueryRunner } from 'typeorm';

// Additive: the printed terms of an equipment annex, and its follow-up link; null for every other form.
export class EquipmentAnnexTerms1791897000000 implements MigrationInterface {
    name = 'EquipmentAnnexTerms1791897000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        // previousAnnexUuid and its index have no writer until the settlement act slice (carry-over).
        await queryRunner.query(`ALTER TABLE "contract_document"
            ADD COLUMN IF NOT EXISTS "annexValueMinor" character varying,
            ADD COLUMN IF NOT EXISTS "annexWriteOffPercent" character varying,
            ADD COLUMN IF NOT EXISTS "annexBrandId" character varying,
            ADD COLUMN IF NOT EXISTS "annexTermFrom" character varying,
            ADD COLUMN IF NOT EXISTS "annexTermTo" character varying,
            ADD COLUMN IF NOT EXISTS "previousAnnexUuid" uuid`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_contract_document_previous_annex"
             ON "contract_document" ("previousAnnexUuid") WHERE "previousAnnexUuid" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contract_document_previous_annex"`);
        await queryRunner.query(`ALTER TABLE "contract_document"
            DROP COLUMN IF EXISTS "annexValueMinor",
            DROP COLUMN IF EXISTS "annexWriteOffPercent",
            DROP COLUMN IF EXISTS "annexBrandId",
            DROP COLUMN IF EXISTS "annexTermFrom",
            DROP COLUMN IF EXISTS "annexTermTo",
            DROP COLUMN IF EXISTS "previousAnnexUuid"`);
    }
}
