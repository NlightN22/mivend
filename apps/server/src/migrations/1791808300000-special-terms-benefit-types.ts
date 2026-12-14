import { MigrationInterface, QueryRunner } from 'typeorm';

export class SpecialTermsBenefitTypes1791808300000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['discount_rule', 'discount_registry_entry']) {
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD "benefitType" character varying NOT NULL DEFAULT 'additional-discount'`,
            );
            await queryRunner.query(`ALTER TABLE "${table}" ADD "fixedPrice" integer`);
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD "currencyCode" character varying(3)`,
            );
            await queryRunner.query(`ALTER TABLE "${table}" ADD "productIds" jsonb`);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['discount_rule', 'discount_registry_entry']) {
            for (const column of ['productIds', 'currencyCode', 'fixedPrice', 'benefitType']) {
                await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "${column}"`);
            }
        }
    }
}
