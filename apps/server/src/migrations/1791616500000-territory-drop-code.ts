import { MigrationInterface, QueryRunner } from 'typeorm';

// The territory is identified by its uuid; the typed code is gone (#433).
export class TerritoryDropCode1791616500000 implements MigrationInterface {
    name = 'TerritoryDropCode1791616500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_territory_code"`);
        await queryRunner.query(`ALTER TABLE "territory" DROP COLUMN "code"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "territory" ADD "code" character varying`);
        await queryRunner.query(`UPDATE "territory" SET "code" = "uuid"::text`);
        await queryRunner.query(`ALTER TABLE "territory" ALTER COLUMN "code" SET NOT NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_territory_code" ON "territory" ("code")`);
    }
}
