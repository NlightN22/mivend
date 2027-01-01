import { MigrationInterface, QueryRunner } from 'typeorm';

// Release after the data step ran (ADR-003 update 2027-01-01). Same guarded swap as 1791899000000, which a
// database still holding two primaries recorded without swapping; this one creates the index when none do.
export class PartnerPrimaryTerritoryUniqueRetry1791901000000 implements MigrationInterface {
    name = 'PartnerPrimaryTerritoryUniqueRetry1791901000000';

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

    public async down(): Promise<void> {
        // The previous migration's down restores the per-channel index.
    }
}
