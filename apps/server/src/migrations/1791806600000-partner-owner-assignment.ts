import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P3.3: the account owner as a dated position assignment; the interim owner column becomes assignments and goes.
export class PartnerOwnerAssignment1791806600000 implements MigrationInterface {
    name = 'PartnerOwnerAssignment1791806600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "staff_position" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "name" character varying NOT NULL, "administratorId" character varying, CONSTRAINT "PK_43eba333fe515db121b16f07b49" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_5d31eb56b21a77f36b419d0ca7" ON "staff_position" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_staff_position_holder" ON "staff_position" ("administratorId") WHERE "administratorId" IS NOT NULL`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_owner_assignment" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "partnerId" integer NOT NULL, "positionId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, "createdByAdministratorId" character varying, CONSTRAINT "EXC_partner_owner_assignment_overlap" EXCLUDE USING gist ("partnerId" WITH =, daterange("validFrom", "validTo") WITH &&), CONSTRAINT "PK_b5b67463af8e02a0fbfdacd722b" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_1a99b7e4f502bd1c7984fc9b13" ON "partner_owner_assignment" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_owner_assignment_open" ON "partner_owner_assignment" ("partnerId") WHERE "validTo" IS NULL`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_owner_assignment_start" ON "partner_owner_assignment" ("partnerId", "validFrom")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_owner_assignment_position" ON "partner_owner_assignment" ("positionId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_owner_assignment" ADD CONSTRAINT "FK_partner_owner_assignment_partner" FOREIGN KEY ("partnerId") REFERENCES "partner"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_owner_assignment" ADD CONSTRAINT "FK_partner_owner_assignment_position" FOREIGN KEY ("positionId") REFERENCES "staff_position"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `INSERT INTO "staff_position" ("uuid", "name", "administratorId")
             SELECT gen_random_uuid(), COALESCE(NULLIF(trim(concat(a."firstName", ' ', a."lastName")), ''), a."id"::text), a."id"::text
             FROM "administrator" a WHERE a."id"::text IN (SELECT "responsibleAdministratorId" FROM "partner")`,
        );
        await queryRunner.query(
            `INSERT INTO "partner_owner_assignment" ("uuid", "partnerId", "positionId", "validFrom")
             SELECT gen_random_uuid(), p."id", sp."id", CURRENT_DATE
             FROM "partner" p JOIN "staff_position" sp ON sp."administratorId" = p."responsibleAdministratorId"`,
        );
        await queryRunner.query(`DROP INDEX "IDX_partner_responsible"`);
        await queryRunner.query(`ALTER TABLE "partner" DROP COLUMN "responsibleAdministratorId"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner" ADD "responsibleAdministratorId" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_responsible" ON "partner" ("responsibleAdministratorId")`,
        );
        await queryRunner.query(`DROP TABLE "partner_owner_assignment"`);
        await queryRunner.query(`DROP TABLE "staff_position"`);
    }
}
