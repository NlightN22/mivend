import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P3.4, additive: dated position holders, the head a position reports to, and an optional position on a territory
// assignee. administratorId stays on both tables and becomes nullable on the assignee so a vacant position can hold it.
export class StaffPositionHolders1791807000000 implements MigrationInterface {
    name = 'StaffPositionHolders1791807000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "staff_position" ADD "headAdministratorId" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_staff_position_head" ON "staff_position" ("headAdministratorId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "staff_position_holder" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "positionId" integer NOT NULL, "administratorId" character varying NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "EXC_staff_position_holder_position" EXCLUDE USING gist ("positionId" WITH =, daterange("validFrom", "validTo") WITH &&), CONSTRAINT "EXC_staff_position_holder_person" EXCLUDE USING gist ("administratorId" WITH =, daterange("validFrom", "validTo") WITH &&), CONSTRAINT "PK_ae26d8404fdbfd5a61519fa3af5" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_caedf52ac13d272aa3ddbc4b5e" ON "staff_position_holder" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_staff_position_holder_open" ON "staff_position_holder" ("positionId") WHERE "validTo" IS NULL`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_staff_position_holder_start" ON "staff_position_holder" ("positionId", "validFrom")`,
        );
        await queryRunner.query(
            `ALTER TABLE "staff_position_holder" ADD CONSTRAINT "FK_staff_position_holder_position" FOREIGN KEY ("positionId") REFERENCES "staff_position"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `INSERT INTO "staff_position_holder" ("uuid", "positionId", "administratorId", "validFrom")
             SELECT gen_random_uuid(), "id", "administratorId", "createdAt"::date FROM "staff_position" WHERE "administratorId" IS NOT NULL`,
        );
        await queryRunner.query(`ALTER TABLE "territory_assignee" ADD "positionId" integer`);
        await queryRunner.query(
            `ALTER TABLE "territory_assignee" ALTER COLUMN "administratorId" DROP NOT NULL`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_assignee_position" ON "territory_assignee" ("positionId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory_assignee" ADD CONSTRAINT "FK_territory_assignee_position" FOREIGN KEY ("positionId") REFERENCES "staff_position"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
    }

    // Drops what up added; records of a vacant position have no person and go with it.
    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "territory_assignee" DROP CONSTRAINT "FK_territory_assignee_position"`,
        );
        await queryRunner.query(`DROP INDEX "IDX_territory_assignee_position"`);
        await queryRunner.query(`DELETE FROM "territory_assignee" WHERE "administratorId" IS NULL`);
        await queryRunner.query(
            `ALTER TABLE "territory_assignee" ALTER COLUMN "administratorId" SET NOT NULL`,
        );
        await queryRunner.query(`ALTER TABLE "territory_assignee" DROP COLUMN "positionId"`);
        await queryRunner.query(`DROP TABLE "staff_position_holder"`);
        await queryRunner.query(`DROP INDEX "IDX_staff_position_head"`);
        await queryRunner.query(`ALTER TABLE "staff_position" DROP COLUMN "headAdministratorId"`);
    }
}
