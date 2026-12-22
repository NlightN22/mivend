import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropRebateOverlapApproval1791859000000 implements MigrationInterface {
    name = 'DropRebateOverlapApproval1791859000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "rebate_settlement" DROP COLUMN IF EXISTS "overlapTrace"`,
        );
        await queryRunner.query(
            `ALTER TABLE "rebate_accrual_slice" DROP COLUMN IF EXISTS "overlapTrace"`,
        );
        await queryRunner.query(`DROP TABLE IF EXISTS "rebate_overlap_approval"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_overlap"`);
    }

    // Overlapping rebates are forbidden outright (owner 2026-12-22); the dropped table held no rows on production.
    public async down(): Promise<void> {
        return;
    }
}
