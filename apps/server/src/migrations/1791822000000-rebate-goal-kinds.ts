import type { MigrationInterface, QueryRunner } from 'typeorm';

const KEYS = `key IN ('rebate-program-turnover', 'rebate-program-volume')`;

// The built-in programme templates allow the per-participant goal kinds, unless someone already changed the list.
export class RebateGoalKinds1791822000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "rebate_template"
                SET definition = jsonb_set(definition, '{goalKinds}', '["threshold","commitment","agreed"]')
              WHERE ${KEYS} AND definition -> 'goalKinds' = '["threshold"]'`,
        );
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "rebate_template" SET definition = jsonb_set(definition, '{goalKinds}', '["threshold"]')
              WHERE ${KEYS} AND definition -> 'goalKinds' = '["threshold","commitment","agreed"]'`,
        );
    }
}
