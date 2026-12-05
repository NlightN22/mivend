import { MigrationInterface, QueryRunner } from 'typeorm';

export class TerritoryProductTransfer1791701500000 implements MigrationInterface {
    name = 'TerritoryProductTransfer1791701500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_transfer_request" ADD "kind" character varying NOT NULL DEFAULT 'counterparty'`,
        );
        await queryRunner.query(`ALTER TABLE "territory_transfer_request" ADD "productMove" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_transfer_request" DROP COLUMN "productMove"`,
        );
        await queryRunner.query(`ALTER TABLE "territory_transfer_request" DROP COLUMN "kind"`);
    }
}
