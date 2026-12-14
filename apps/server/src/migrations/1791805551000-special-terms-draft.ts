import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: a special terms request can be saved unfinished; only relaxes constraints and adds columns.
export class SpecialTermsDraft1791805551000 implements MigrationInterface {
    name = 'SpecialTermsDraft1791805551000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "draft" jsonb`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "initiatorAdministratorId" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" ALTER COLUMN "payload" DROP NOT NULL`,
        );
        for (const column of ['priceTypeCode', 'percent', 'validFrom', 'validTo']) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" ALTER COLUMN "${column}" DROP NOT NULL`,
            );
        }
    }

    // Drafts cannot survive the old constraints.
    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "discount_registry_entry" WHERE "status" = 'draft'`);
        await queryRunner.query(`DELETE FROM "discount_grant_request" WHERE "status" = 'draft'`);
        for (const column of ['priceTypeCode', 'percent', 'validFrom', 'validTo']) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" ALTER COLUMN "${column}" SET NOT NULL`,
            );
        }
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" ALTER COLUMN "payload" SET NOT NULL`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "initiatorAdministratorId"`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "draft"`,
        );
    }
}
