import { MigrationInterface, QueryRunner } from 'typeorm';

// The territory task goes to a person (the head found in the reporting hierarchy), or to a department when the counterparty has no manager.
export class TerritoryTaskSubject1791617900000 implements MigrationInterface {
    name = 'TerritoryTaskSubject1791617900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "external_territory_task_episode" RENAME COLUMN "departmentErpId" TO "subjectErpId"`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_territory_task_episode" ADD "subjectKind" character varying NOT NULL DEFAULT 'department'`,
        );
        await queryRunner.query(`DROP INDEX "IDX_external_territory_task_episode_dept"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_territory_task_episode_subject" ON "external_territory_task_episode" ("subjectErpId", "episode")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_external_territory_task_episode_subject"`);
        await queryRunner.query(
            `ALTER TABLE "external_territory_task_episode" DROP COLUMN "subjectKind"`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_territory_task_episode" RENAME COLUMN "subjectErpId" TO "departmentErpId"`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_territory_task_episode_dept" ON "external_territory_task_episode" ("departmentErpId", "episode")`,
        );
    }
}
