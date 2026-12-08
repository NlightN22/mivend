import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RemoveLegacyApprovalRights1791703300000 } from '../../migrations/1791703300000-remove-legacy-approval-rights';

const { schema, extra } = testSchemaOptions('remove_legacy_approval_rights_migration');
let dataSource: DataSource;

const permissionsOf = async (code: string): Promise<string[]> => {
    const rows: Array<{ permissions: string }> = await dataSource.query(
        `SELECT permissions FROM role WHERE code = $1`,
        [code],
    );
    return rows[0].permissions.split(',');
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
        `CREATE TABLE role (id serial PRIMARY KEY, code text, permissions text)`,
    );
    await dataSource.query(
        `INSERT INTO role (code, permissions) VALUES
            ('general-director', 'Authenticated,ReadOrder,ApproveDiscountRequest,ApproveSecurityLimit,ManageApprovalWorkflows'),
            ('security-officer', 'ApproveSecurityLimit'),
            ('custom-role', 'ReadOrder,ApproveDiscountRequest,RequestCreditTermApproval'),
            ('manager', 'ReadOrder,RequestCreditTermApproval')`,
    );
    const runner = dataSource.createQueryRunner();
    try {
        await new RemoveLegacyApprovalRights1791703300000().up(runner);
    } finally {
        await runner.release();
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('remove legacy approval rights migration', () => {
    it('removes the three rights from every role and keeps the other rights', async () => {
        expect(await permissionsOf('general-director')).toEqual(['Authenticated', 'ReadOrder']);
        expect(await permissionsOf('custom-role')).toEqual([
            'ReadOrder',
            'RequestCreditTermApproval',
        ]);
        expect(await permissionsOf('manager')).toEqual(['ReadOrder', 'RequestCreditTermApproval']);
    });

    it('keeps a role that held only a removed right, with an empty list', async () => {
        expect(await permissionsOf('security-officer')).toEqual(['']);
    });

    it('is idempotent', async () => {
        const runner = dataSource.createQueryRunner();
        try {
            await new RemoveLegacyApprovalRights1791703300000().up(runner);
        } finally {
            await runner.release();
        }
        expect(await permissionsOf('general-director')).toEqual(['Authenticated', 'ReadOrder']);
    });
});
