import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: a manager shows settled special terms to the named customers; additive.
export class SpecialTermsPublished1791805540000 implements MigrationInterface {
    name = 'SpecialTermsPublished1791805540000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "publishedToClient" boolean NOT NULL DEFAULT false`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "publishedToClient"`,
        );
    }
}
