import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import { DEFAULT_ROLES } from '@mivend/plugin-access-control';

import { HeadTemporaryManagerOperatorRights1791851000000 } from '../../migrations/1791851000000-head-temporary-manager-operator-rights';

const { schema, extra } = testSchemaOptions('head_temporary_rights_migration');
let dataSource: DataSource;
const codes = (role: string): string[] =>
    DEFAULT_ROLES.find(r => r.code === role)?.permissions ?? [];
const headBase = codes('department-head');

const migrate = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new HeadTemporaryManagerOperatorRights1791851000000()[direction](runner);
    } finally {
        await runner.release();
    }
};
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
        `INSERT INTO role (code, permissions) VALUES ('department-head', $1), ('manager', $2)`,
        [['Authenticated', ...headBase].join(','), codes('manager').join(',')],
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('department head temporary union of manager and operator rights (#527)', () => {
    it('up gives the head the union once and leaves other roles alone', async () => {
        await migrate('up');
        await migrate('up');
        const head = await permissionsOf('department-head');
        expect(new Set(head)).toEqual(
            new Set(['Authenticated', ...headBase, ...codes('manager'), ...codes('operator')]),
        );
        expect(new Set(head).size).toBe(head.length);
        expect(await permissionsOf('manager')).toEqual(codes('manager'));
    });

    it('down returns the head to its own rights', async () => {
        await migrate('down');
        expect(await permissionsOf('department-head')).toEqual(['Authenticated', ...headBase]);
    });
});
