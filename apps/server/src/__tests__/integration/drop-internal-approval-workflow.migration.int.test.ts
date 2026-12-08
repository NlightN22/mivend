import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DropInternalApprovalWorkflow1791703400000 } from '../../migrations/1791703400000-drop-internal-approval-workflow';

const { schema, extra } = testSchemaOptions('drop_internal_approval_workflow_migration');
let dataSource: DataSource;

const tableExists = async (name: string): Promise<boolean> => {
    const rows: Array<{ found: string | null }> = await dataSource.query(
        `SELECT to_regclass($1) AS found`,
        [`${schema}.${name}`],
    );
    return rows[0].found !== null;
};

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new DropInternalApprovalWorkflow1791703400000()[direction](runner);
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
        `CREATE TABLE discount_registry_entry (id serial PRIMARY KEY, "approvalRequestId" varchar, "ruleErpId" varchar)`,
    );
    await dataSource.query(
        `CREATE INDEX "IDX_a90a6bc75195e6cf6d9b310d92" ON discount_registry_entry ("approvalRequestId")`,
    );
    await dataSource.query(`CREATE TABLE approval_request (id serial PRIMARY KEY, status varchar)`);
    await dataSource.query(`CREATE TABLE approval_step (id serial PRIMARY KEY)`);
    await dataSource.query(`CREATE TABLE workflow_definition (id serial PRIMARY KEY)`);
    await dataSource.query(`INSERT INTO approval_request (status) VALUES ('pending')`);
    await dataSource.query(
        `INSERT INTO discount_registry_entry ("approvalRequestId", "ruleErpId") VALUES ('7', 'portal-7')`,
    );
    await run('up');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('drop internal approval workflow migration', () => {
    it('drops the three tables, open requests included', async () => {
        for (const name of ['approval_request', 'approval_step', 'workflow_definition'])
            expect(await tableExists(name), name).toBe(false);
    });

    it('drops the registry link column and keeps the rest of the entry', async () => {
        const columns: Array<{ column_name: string }> = await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'discount_registry_entry'`,
            [schema],
        );
        expect(columns.map(c => c.column_name).sort()).toEqual(['id', 'ruleErpId']);
        const rows = await dataSource.query(`SELECT "ruleErpId" FROM discount_registry_entry`);
        expect(rows).toEqual([{ ruleErpId: 'portal-7' }]);
    });

    it('is reversible to empty tables and an empty link column', async () => {
        await run('down');
        for (const name of ['approval_request', 'approval_step', 'workflow_definition'])
            expect(await tableExists(name), name).toBe(true);
        const rows = await dataSource.query(
            `SELECT "approvalRequestId" FROM discount_registry_entry`,
        );
        expect(rows).toEqual([{ approvalRequestId: null }]);
    });
});
