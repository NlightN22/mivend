import { MigrationInterface, QueryRunner } from 'typeorm';

export class TerritoryRangeGain1791701700000 implements MigrationInterface {
    name = 'TerritoryRangeGain1791701700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_range_gain_application" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "territoryId" integer NOT NULL, "effectiveFrom" date NOT NULL, "productCount" integer NOT NULL, "productIds" integer array NOT NULL, CONSTRAINT "PK_territory_range_gain_application" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_98ebfd58e284ce290f9b75f489" ON "territory_range_gain_application" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_range_gain_application_territory" ON "territory_range_gain_application" ("territoryId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_territory_task_episode" ADD "taskKind" character varying NOT NULL DEFAULT 'territory.unassigned'`,
        );
        await queryRunner.query(`DROP INDEX "IDX_external_territory_task_episode_subject"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_territory_task_episode_subject" ON "external_territory_task_episode" ("taskKind", "subjectErpId", "episode")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "external_territory_task_episode" WHERE "taskKind" <> 'territory.unassigned'`,
        );
        await queryRunner.query(`DROP INDEX "IDX_external_territory_task_episode_subject"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_territory_task_episode_subject" ON "external_territory_task_episode" ("subjectErpId", "episode")`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_territory_task_episode" DROP COLUMN "taskKind"`,
        );
        await queryRunner.query(`DROP TABLE "territory_range_gain_application"`);
    }
}
