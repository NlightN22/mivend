import { MigrationInterface, QueryRunner } from 'typeorm';

// A territory has a head (the owner of its plans); existing rows take the first assignee, else the first administrator (#433).
// The administrator fallback only fills empty data: a territory without assignees has no better owner.
export class TerritoryHead1791616800000 implements MigrationInterface {
    name = 'TerritoryHead1791616800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory" ADD "headAdministratorId" character varying`,
        );
        await queryRunner.query(
            `UPDATE "territory" t SET "headAdministratorId" = COALESCE(
                (SELECT a."administratorId" FROM "territory_assignee" a WHERE a."territoryId" = t."id" ORDER BY a."validFrom", a."id" LIMIT 1),
                (SELECT MIN("id")::text FROM "administrator"))`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory" ALTER COLUMN "headAdministratorId" SET NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "territory" DROP COLUMN "headAdministratorId"`);
    }
}
