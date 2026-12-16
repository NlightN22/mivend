import { MigrationInterface, QueryRunner } from 'typeorm';

// A goal follows a partner commitment (link plus copied target) or a typed figure; a contract commitment link becomes a typed figure.
export class RebatePartnerCommitmentGoal1791810500000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE rebate_agreement ADD COLUMN IF NOT EXISTS "goalPartnerCommitmentUuid" uuid,
                ADD COLUMN IF NOT EXISTS "goalSnapshotAmount" bigint`);
        await queryRunner.query(`
            DO $$ BEGIN
              IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rebate_agreement' AND column_name = 'goalCommitmentUuid') THEN
                UPDATE rebate_agreement a SET "goalAmount" = round(cc.target * 100)::bigint
                  FROM contract_commitment cc JOIN contract k ON k.id = cc."contractId"
                 WHERE cc.uuid = a."goalCommitmentUuid" AND a."goalAmount" IS NULL
                   AND cc.kind = 'amount' AND k.currency = a.currency AND round(cc.target * 100) > 0;
                ALTER TABLE rebate_agreement DROP COLUMN "goalCommitmentUuid";
              END IF;
              IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rebate_program_participation' AND column_name = 'commitmentUuid') THEN
                UPDATE rebate_program_participation x SET "goalAmount" = round(cc.target * 100)::bigint
                  FROM contract_commitment cc JOIN contract k ON k.id = cc."contractId", rebate_program p
                 WHERE cc.uuid = x."commitmentUuid" AND p.uuid = x."programUuid" AND x."goalAmount" IS NULL
                   AND cc.kind = 'amount' AND k.currency = p.currency AND round(cc.target * 100) > 0;
                UPDATE rebate_program_participation SET "commitmentUuid" = NULL WHERE "commitmentUuid" IS NOT NULL;
                ALTER TABLE rebate_program_participation RENAME COLUMN "commitmentUuid" TO "goalPartnerCommitmentUuid";
              END IF;
            END $$`);
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE rebate_agreement SET "goalAmount" = "goalSnapshotAmount"
             WHERE "goalAmount" IS NULL AND "goalSnapshotAmount" IS NOT NULL`);
        await queryRunner.query(`
            ALTER TABLE rebate_agreement DROP COLUMN IF EXISTS "goalPartnerCommitmentUuid",
                DROP COLUMN IF EXISTS "goalSnapshotAmount", ADD COLUMN IF NOT EXISTS "goalCommitmentUuid" uuid`);
        await queryRunner.query(`
            DO $$ BEGIN
              IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rebate_program_participation' AND column_name = 'goalPartnerCommitmentUuid') THEN
                ALTER TABLE rebate_program_participation RENAME COLUMN "goalPartnerCommitmentUuid" TO "commitmentUuid";
              END IF;
            END $$`);
        await queryRunner.query(
            `UPDATE rebate_program_participation SET "commitmentUuid" = NULL WHERE "commitmentUuid" IS NOT NULL`,
        );
    }
}
