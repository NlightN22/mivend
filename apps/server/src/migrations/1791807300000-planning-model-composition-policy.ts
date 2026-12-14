import { MigrationInterface, QueryRunner } from 'typeorm';

const KIND_POLICIES: Array<[string, string]> = [
    ['financial', 'DYNAMIC'],
    ['territory', 'FIXED'],
    ['partner', 'DYNAMIC'],
    ['distribution', 'FIXED'],
];

// #471 P4.4: composition policy of a model; existing models keep today's behaviour (the participants are frozen on the composition day).
export class PlanningModelCompositionPolicy1791807300000 implements MigrationInterface {
    name = 'PlanningModelCompositionPolicy1791807300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "planning_model_kind" ADD "defaultCompositionPolicy" character varying NOT NULL DEFAULT 'FIXED'`,
        );
        await queryRunner.query(
            `ALTER TABLE "planning_model" ADD "compositionPolicy" character varying NOT NULL DEFAULT 'FIXED'`,
        );
        for (const [code, policy] of KIND_POLICIES) {
            await queryRunner.query(
                `UPDATE "planning_model_kind" SET "defaultCompositionPolicy" = $2 WHERE "code" = $1`,
                [code, policy],
            );
        }
        await queryRunner.query(
            `UPDATE "planning_model" m SET "compositionPolicy" = k."defaultCompositionPolicy" FROM "planning_model_kind" k WHERE k.id = m."kindId"`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "planning_model" DROP COLUMN "compositionPolicy"`);
        await queryRunner.query(
            `ALTER TABLE "planning_model_kind" DROP COLUMN "defaultCompositionPolicy"`,
        );
    }
}
