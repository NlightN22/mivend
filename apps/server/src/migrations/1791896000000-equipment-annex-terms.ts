import { MigrationInterface, QueryRunner } from 'typeorm';

// Additive: the printed terms of an equipment annex, its follow-up link, the settlement act link and the outcome; null for every other form.
export class EquipmentAnnexTerms1791896000000 implements MigrationInterface {
    name = 'EquipmentAnnexTerms1791896000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_document"
            ADD COLUMN IF NOT EXISTS "annexValueMinor" character varying,
            ADD COLUMN IF NOT EXISTS "annexWriteOffPercent" character varying,
            ADD COLUMN IF NOT EXISTS "annexBrandId" character varying,
            ADD COLUMN IF NOT EXISTS "annexTermFrom" character varying,
            ADD COLUMN IF NOT EXISTS "annexTermTo" character varying,
            ADD COLUMN IF NOT EXISTS "previousAnnexUuid" uuid,
            ADD COLUMN IF NOT EXISTS "settlement" character varying,
            ADD COLUMN IF NOT EXISTS "settledAt" timestamp,
            ADD COLUMN IF NOT EXISTS "settledByActUuid" uuid,
            ADD COLUMN IF NOT EXISTS "actAnnexUuid" uuid,
            ADD COLUMN IF NOT EXISTS "actOutcome" character varying,
            ADD COLUMN IF NOT EXISTS "returnedEquipment" text`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_contract_document_previous_annex"
             ON "contract_document" ("previousAnnexUuid") WHERE "previousAnnexUuid" IS NOT NULL`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_contract_document_act_annex"
             ON "contract_document" ("actAnnexUuid") WHERE "actAnnexUuid" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contract_document_act_annex"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contract_document_previous_annex"`);
        await queryRunner.query(`ALTER TABLE "contract_document"
            DROP COLUMN IF EXISTS "annexValueMinor",
            DROP COLUMN IF EXISTS "annexWriteOffPercent",
            DROP COLUMN IF EXISTS "annexBrandId",
            DROP COLUMN IF EXISTS "annexTermFrom",
            DROP COLUMN IF EXISTS "annexTermTo",
            DROP COLUMN IF EXISTS "previousAnnexUuid",
            DROP COLUMN IF EXISTS "settlement",
            DROP COLUMN IF EXISTS "settledAt",
            DROP COLUMN IF EXISTS "settledByActUuid",
            DROP COLUMN IF EXISTS "actAnnexUuid",
            DROP COLUMN IF EXISTS "actOutcome",
            DROP COLUMN IF EXISTS "returnedEquipment"`);
    }
}
