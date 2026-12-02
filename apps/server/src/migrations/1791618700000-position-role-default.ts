import { MigrationInterface, QueryRunner } from 'typeorm';

// #450: staff-maintained default portal role by ERP position (exact or by a keyword of the name).
export class PositionRoleDefault1791618700000 implements MigrationInterface {
    name = 'PositionRoleDefault1791618700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "position_role_default" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "kind" character varying NOT NULL, "positionErpId" character varying, "keyword" character varying, "roleCode" character varying NOT NULL, "priority" integer NOT NULL DEFAULT '100', "id" SERIAL NOT NULL, CONSTRAINT "PK_746094cbfadec9241ac404a516c" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_53851224e8566bf6ee2b3d973b" ON "position_role_default" ("positionErpId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_4791b0d59c3aff8a545505636d" ON "position_role_default" ("keyword")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "position_role_default"`);
    }
}
