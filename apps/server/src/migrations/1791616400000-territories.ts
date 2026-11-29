import { MigrationInterface, QueryRunner } from 'typeorm';

// Sales territories with dated members and assignees (#433).
export class Territories1791616400000 implements MigrationInterface {
    name = 'Territories1791616400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const base = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL`;
        await queryRunner.query(
            `CREATE TABLE "territory" (${base}, "code" character varying NOT NULL, "name" character varying NOT NULL, "departmentErpId" character varying NOT NULL, "channel" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'active', CONSTRAINT "PK_2250448f958bc52a8d040b48f82" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_member" (${base}, "territoryId" integer NOT NULL, "counterpartyId" integer NOT NULL, "channel" character varying NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "PK_0aad133e9358625022afc5c5d8d" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_assignee" (${base}, "territoryId" integer NOT NULL, "administratorId" character varying NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "PK_45e782c7d9e4355371cf02e2c0d" PRIMARY KEY ("id"))`,
        );
        const indexes = [
            `CREATE UNIQUE INDEX "IDX_f81c336fdeab7954795b004db1" ON "territory" ("uuid")`,
            `CREATE UNIQUE INDEX "IDX_territory_code" ON "territory" ("code")`,
            `CREATE INDEX "IDX_territory_department" ON "territory" ("departmentErpId")`,
            `CREATE UNIQUE INDEX "IDX_49e81503c265a61f31c1d980f6" ON "territory_member" ("uuid")`,
            `CREATE UNIQUE INDEX "IDX_territory_member_open" ON "territory_member" ("counterpartyId", "channel") WHERE "validTo" IS NULL`,
            `CREATE UNIQUE INDEX "IDX_territory_member_start" ON "territory_member" ("territoryId", "counterpartyId", "validFrom")`,
            `CREATE INDEX "IDX_territory_member_territory" ON "territory_member" ("territoryId")`,
            `CREATE UNIQUE INDEX "IDX_a13609e2c0994f4a21101816b0" ON "territory_assignee" ("uuid")`,
            `CREATE UNIQUE INDEX "IDX_territory_assignee_open" ON "territory_assignee" ("territoryId") WHERE "validTo" IS NULL`,
            `CREATE UNIQUE INDEX "IDX_territory_assignee_start" ON "territory_assignee" ("territoryId", "validFrom")`,
            `CREATE INDEX "IDX_territory_assignee_admin" ON "territory_assignee" ("administratorId")`,
        ];
        for (const sql of indexes) await queryRunner.query(sql);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_assignee"`);
        await queryRunner.query(`DROP TABLE "territory_member"`);
        await queryRunner.query(`DROP TABLE "territory"`);
    }
}
