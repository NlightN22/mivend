import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: the registry row snapshots who filed the request and the partners of its counterparties; additive.
export class SpecialTermsInitiatorPartner1791805550000 implements MigrationInterface {
    name = 'SpecialTermsInitiatorPartner1791805550000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "initiatorAdministratorId" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "initiatorName" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "partnerIds" text array`,
        );
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "partnerNames" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_discount_registry_entry_initiator" ON "discount_registry_entry" ("initiatorAdministratorId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_discount_registry_entry_initiator"`);
        for (const column of [
            'partnerNames',
            'partnerIds',
            'initiatorName',
            'initiatorAdministratorId',
        ]) {
            await queryRunner.query(
                `ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "${column}"`,
            );
        }
    }
}
