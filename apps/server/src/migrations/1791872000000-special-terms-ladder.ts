import { MigrationInterface, QueryRunner } from 'typeorm';

// #540: the threshold steps of special terms given as a ladder; additive, null for every existing row.
export class SpecialTermsLadder1791872000000 implements MigrationInterface {
    name = 'SpecialTermsLadder1791872000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "ladder" jsonb`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "ladder"`,
        );
    }
}
