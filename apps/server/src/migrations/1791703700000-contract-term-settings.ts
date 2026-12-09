import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: the maximum contract term and the expiring threshold live in the global settings.
export class ContractTermSettings1791703700000 implements MigrationInterface {
    name = 'ContractTermSettings1791703700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD "customFieldsContractmaxtermmonths" integer DEFAULT '12'`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD "customFieldsContractexpiringdays" integer DEFAULT '30'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN "customFieldsContractexpiringdays"`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN "customFieldsContractmaxtermmonths"`,
        );
    }
}
