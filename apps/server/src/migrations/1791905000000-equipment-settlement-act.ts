import { MigrationInterface, QueryRunner } from 'typeorm';

// Additive: the settlement act link, outcome and approval state, and the settlement of the annex it closes.
export class EquipmentSettlementAct1791905000000 implements MigrationInterface {
    name = 'EquipmentSettlementAct1791905000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_document"
            ADD COLUMN IF NOT EXISTS "settlement" character varying,
            ADD COLUMN IF NOT EXISTS "settledAt" timestamp,
            ADD COLUMN IF NOT EXISTS "settledByActUuid" uuid,
            ADD COLUMN IF NOT EXISTS "actAnnexUuid" uuid,
            ADD COLUMN IF NOT EXISTS "actOutcome" character varying,
            ADD COLUMN IF NOT EXISTS "actState" character varying,
            ADD COLUMN IF NOT EXISTS "actDetails" jsonb,
            ADD COLUMN IF NOT EXISTS "returnedEquipment" text`);
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contract_document_act_annex"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "UQ_contract_document_act_annex"
             ON "contract_document" ("actAnnexUuid")
             WHERE "actAnnexUuid" IS NOT NULL AND "actState" IN ('pending', 'approved')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contract_document_act_annex"`);
        await queryRunner.query(`ALTER TABLE "contract_document"
            DROP COLUMN IF EXISTS "settlement",
            DROP COLUMN IF EXISTS "settledAt",
            DROP COLUMN IF EXISTS "settledByActUuid",
            DROP COLUMN IF EXISTS "actAnnexUuid",
            DROP COLUMN IF EXISTS "actOutcome",
            DROP COLUMN IF EXISTS "actState",
            DROP COLUMN IF EXISTS "actDetails",
            DROP COLUMN IF EXISTS "returnedEquipment"`);
    }
}
