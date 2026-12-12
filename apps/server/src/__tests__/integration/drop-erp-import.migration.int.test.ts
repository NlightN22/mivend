import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DropErpImport1791805100000 } from '../../migrations/1791805100000-drop-erp-import';

const { schema, extra } = testSchemaOptions('drop_erp_import_migration');
let dataSource: DataSource;

const tableExists = async (name: string): Promise<boolean> => {
    const rows: Array<{ found: string | null }> = await dataSource.query(
        `SELECT to_regclass($1) AS found`,
        [`${schema}.${name}`],
    );
    return rows[0].found !== null;
};

const columns = async (table: string): Promise<string[]> => {
    const rows: Array<{ column_name: string }> = await dataSource.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2`,
        [schema, table],
    );
    return rows.map(r => r.column_name).sort();
};

const up = async (): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new DropErpImport1791805100000().up(runner);
    } finally {
        await runner.release();
    }
};

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE document (id serial PRIMARY KEY, number varchar, source varchar NOT NULL, "erpId" varchar)`,
    );
    await dataSource.query(
        `CREATE UNIQUE INDEX "IDX_document_erp_id" ON document ("erpId") WHERE "erpId" IS NOT NULL`,
    );
    await dataSource.query(`CREATE TABLE erp_import_run (id serial PRIMARY KEY)`);
    await dataSource.query(
        `CREATE TABLE erp_import_run_error (id serial PRIMARY KEY, "runId" integer REFERENCES erp_import_run(id))`,
    );
    await dataSource.query(`INSERT INTO erp_import_run DEFAULT VALUES`);
    await dataSource.query(`INSERT INTO erp_import_run_error ("runId") VALUES (1)`);
    await dataSource.query(
        `INSERT INTO document (number, source, "erpId") VALUES ('RET-1', 'erp', 'doc-1'), ('PF-1', 'generated', NULL), ('RECON-1', 'erp', 'doc-2')`,
    );
    await up();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('drop erp import migration', () => {
    it('deletes the ERP-sourced documents and keeps the generated ones', async () => {
        const rows = await dataSource.query(`SELECT number, source FROM document`);
        expect(rows).toEqual([{ number: 'PF-1', source: 'generated' }]);
    });

    it('drops the import run journal tables', async () => {
        expect(await tableExists('erp_import_run')).toBe(false);
        expect(await tableExists('erp_import_run_error')).toBe(false);
    });

    it('drops the document ERP id column with its index', async () => {
        expect(await columns('document')).toEqual(['id', 'number', 'source']);
    });

    it('can run again on a database that no longer has any of it', async () => {
        await expect(up()).resolves.toBeUndefined();
    });
});
