import { MigrationInterface, QueryRunner } from 'typeorm';

const REGISTRY_SNAPSHOT = [
    ['initiatorAdministratorId', 'character varying'],
    ['initiatorName', 'character varying'],
    ['partnerIds', 'text array'],
    ['partnerNames', 'character varying'],
    ['commitmentMissAction', 'character varying(20)'],
];
const REQUEST_DRAFT = [
    ['draft', 'jsonb'],
    ['initiatorAdministratorId', 'character varying'],
];
const INCOMPLETE_IN_DRAFT = ['priceTypeCode', 'percent', 'validFrom', 'validTo'];

// #487: initiator and partner snapshot on the registry, and a request saved unfinished; only adds and relaxes.
export class SpecialTermsInitiatorPartner1791805550000 implements MigrationInterface {
    name = 'SpecialTermsInitiatorPartner1791805550000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const [column, type] of REGISTRY_SNAPSHOT) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "${column}" ${type}`,
            );
        }
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_discount_registry_entry_initiator" ON "discount_registry_entry" ("initiatorAdministratorId")`,
        );
        for (const [column, type] of REQUEST_DRAFT) {
            await queryRunner.query(
                `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "${column}" ${type}`,
            );
        }
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" ALTER COLUMN "payload" DROP NOT NULL`,
        );
        for (const column of INCOMPLETE_IN_DRAFT) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" ALTER COLUMN "${column}" DROP NOT NULL`,
            );
        }
    }

    // Drafts cannot survive the old constraints.
    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "discount_registry_entry" WHERE "status" = 'draft'`);
        await queryRunner.query(`DELETE FROM "discount_grant_request" WHERE "status" = 'draft'`);
        for (const column of INCOMPLETE_IN_DRAFT) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" ALTER COLUMN "${column}" SET NOT NULL`,
            );
        }
        await queryRunner.query(
            `ALTER TABLE "discount_grant_request" ALTER COLUMN "payload" SET NOT NULL`,
        );
        for (const [column] of REQUEST_DRAFT) {
            await queryRunner.query(
                `ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "${column}"`,
            );
        }
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_discount_registry_entry_initiator"`);
        for (const [column] of REGISTRY_SNAPSHOT) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "${column}"`,
            );
        }
    }
}
