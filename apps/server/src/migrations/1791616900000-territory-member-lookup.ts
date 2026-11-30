import { MigrationInterface, QueryRunner } from 'typeorm';

// The closed and future-dated rows of a counterparty in a channel are read by the coverage views (#433).
export class TerritoryMemberLookup1791616900000 implements MigrationInterface {
    name = 'TerritoryMemberLookup1791616900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_member_counterparty_channel" ON "territory_member" ("counterpartyId", "channelId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_territory_member_counterparty_channel"`);
    }
}
