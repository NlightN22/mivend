import { MigrationInterface, QueryRunner } from 'typeorm';

// The warn-from / block-from schedule of a check policy (#548 B2); additive, both null keeps every row as it was.
export class CheckPolicySchedule1791903100000 implements MigrationInterface {
    name = 'CheckPolicySchedule1791903100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "check_policy"
            ADD COLUMN IF NOT EXISTS "warnFrom" date,
            ADD COLUMN IF NOT EXISTS "blockFrom" date`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "check_policy" DROP COLUMN "blockFrom", DROP COLUMN "warnFrom"`,
        );
    }
}
