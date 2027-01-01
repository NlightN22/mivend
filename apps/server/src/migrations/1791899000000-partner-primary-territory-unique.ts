import { MigrationInterface, QueryRunner } from 'typeorm';

// One open primary territory per partner across all channels. While any partner still holds two, nothing changes
// and the service refusal is the only guard; the data step runs earlier in the same release and clears them.
export class PartnerPrimaryTerritoryUnique1791899000000 implements MigrationInterface {
    name = 'PartnerPrimaryTerritoryUnique1791899000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM "partner_territory_member"
                            WHERE "validTo" IS NULL AND "kind" = 'primary'
                            GROUP BY "partnerId" HAVING count(*) > 1) THEN
                CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_territory_member_open_partner"
                    ON "partner_territory_member" ("partnerId") WHERE "validTo" IS NULL AND "kind" = 'primary';
                DROP INDEX IF EXISTS "IDX_partner_territory_member_open";
            END IF;
        END $$`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_territory_member_open" ON "partner_territory_member" ("partnerId", "channelId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
        );
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_partner_territory_member_open_partner"`);
    }
}
