import { MigrationInterface, QueryRunner } from 'typeorm';

// Territory membership is partner based (#555): the legacy counterparty member table and the cutover backfill log go.
export class DropTerritoryMember1791902000000 implements MigrationInterface {
    name = 'DropTerritoryMember1791902000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "partner_territory_backfill_log"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "territory_member"`);
    }

    public async down(): Promise<void> {
        throw new Error('The legacy counterparty territory member table is not restored');
    }
}
