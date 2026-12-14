import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: an early stop of special terms and marketing activities, kept on the registry row.
export class DiscountGrantStop1791808310000 implements MigrationInterface {
    name = 'DiscountGrantStop1791808310000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD "stoppedAt" TIMESTAMP,
                ADD "stopReason" character varying(500), ADD "stoppedByName" character varying`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN "stoppedByName",
                DROP COLUMN "stopReason", DROP COLUMN "stoppedAt"`,
        );
    }
}
