import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SpecialTermsForm1791871000000 } from '../../migrations/1791871000000-special-terms-form';

const { schema, extra } = testSchemaOptions('special_terms_form_migration');
let db: DataSource;

async function run(direction: 'up' | 'down'): Promise<void> {
    const runner = db.createQueryRunner();
    try {
        await new SpecialTermsForm1791871000000()[direction](runner);
    } finally {
        await runner.release();
    }
}

const tableExists = async (): Promise<boolean> =>
    (
        await db.query(
            `SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'special_terms_form'`,
            [schema],
        )
    ).length > 0;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

describe('special terms form migration', () => {
    it('creates the table with TypeORM names and the number sequence, and reverts', async () => {
        await run('up');
        expect(await tableExists()).toBe(true);
        const names = await db.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'special_terms_form' ORDER BY indexname`,
            [schema],
        );
        expect(names.map((r: { indexname: string }) => r.indexname)).toEqual([
            'IDX_1e7c1c34c483d0e9445ae52e51',
            'IDX_special_terms_form_entry',
            'PK_36e90ebba6c1f3bcacdecdf2e2c',
        ]);
        const [next] = await db.query(
            `SELECT nextval('mivend_number_seq_special_terms_form') AS n`,
        );
        expect(String(next.n)).toBe('1');
        await run('down');
        expect(await tableExists()).toBe(false);
    });
});
