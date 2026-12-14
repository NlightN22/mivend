import { MigrationInterface, QueryRunner } from 'typeorm';

const LISTS = ['mechanics', 'documentKinds', 'allowedRoles', 'fieldRules'];
const NULLABLE = [
    ['number', 'character varying'],
    ['name', 'character varying'],
    ['purpose', 'character varying'],
    ['publishedAt', 'TIMESTAMP'],
    ['retiredAt', 'TIMESTAMP'],
    ['createdByUserId', 'integer'],
    ['publishedByUserId', 'integer'],
];

// ADR-010 mechanism templates: the rebate template table becomes a managed, versioned catalog; additive.
export class MechanismTemplates1791808000000 implements MigrationInterface {
    name = 'MechanismTemplates1791808000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        const add = (column: string): Promise<unknown> =>
            run(`ALTER TABLE "rebate_template" ADD ${column}`);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_mechanism_template" START 1`);
        for (const [column, type] of NULLABLE) await add(`"${column}" ${type}`);
        for (const column of LISTS) await add(`"${column}" jsonb NOT NULL DEFAULT '[]'`);
        await add(`"controlLevel" character varying NOT NULL DEFAULT 'standard'`);
        await add(`"compatibility" character varying NOT NULL DEFAULT 'largest-benefit'`);
        await add(`"revision" integer NOT NULL DEFAULT '1'`);
        await run(`ALTER TABLE "rebate_template" ALTER COLUMN "nameKey" DROP NOT NULL`);
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_template_number_version" ON "rebate_template" ("number", "version")`,
        );
        for (const [index, status] of [
            ['IDX_rebate_template_one_published', 'published'],
            ['IDX_rebate_template_one_draft', 'draft'],
        ]) {
            await run(
                `CREATE UNIQUE INDEX "${index}" ON "rebate_template" ("key") WHERE "status" = '${status}'`,
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const index of ['one_draft', 'one_published', 'number_version']) {
            await queryRunner.query(`DROP INDEX "IDX_rebate_template_${index}"`);
        }
        const columns = [
            ...NULLABLE.map(c => c[0]),
            ...LISTS,
            'controlLevel',
            'compatibility',
            'revision',
        ];
        for (const column of columns) {
            await queryRunner.query(`ALTER TABLE "rebate_template" DROP COLUMN "${column}"`);
        }
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_mechanism_template"`);
    }
}
