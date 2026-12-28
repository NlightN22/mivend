import { MigrationInterface, QueryRunner } from 'typeorm';

const RECIPIENT_CHANGE_UUID = 'IDX_76185c8c0686a1d17da1569ca9';
const SETTLEMENT_PART_UUID = 'IDX_3172705bcf4720ff441f56f023';

// #536: the unique uuid index of both rebate tables carries the name the entity expects.
export class RebateUuidIndexNames1791868000000 implements MigrationInterface {
    name = 'RebateUuidIndexNames1791868000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "${RECIPIENT_CHANGE_UUID}" ON "rebate_recipient_change" ("uuid")`,
        );
        await queryRunner.query(
            `ALTER INDEX IF EXISTS "IDX_rebate_settlement_part_uuid" RENAME TO "${SETTLEMENT_PART_UUID}"`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "${RECIPIENT_CHANGE_UUID}"`);
        await queryRunner.query(
            `ALTER INDEX IF EXISTS "${SETTLEMENT_PART_UUID}" RENAME TO "IDX_rebate_settlement_part_uuid"`,
        );
    }
}
