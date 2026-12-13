import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P3.2 package C: a transfer request snapshots the partners that move; older requests keep an empty list.
export class TerritoryTransferPartners1791806000000 implements MigrationInterface {
    name = 'TerritoryTransferPartners1791806000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_transfer_request" ADD "partners" jsonb NOT NULL DEFAULT '[]'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "territory_transfer_request" DROP COLUMN "partners"`);
    }
}
