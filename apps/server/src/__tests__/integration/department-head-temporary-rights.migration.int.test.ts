import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import { DEFAULT_ROLES } from '@mivend/plugin-access-control';

import {
    HEAD_TEMPORARY_PERMISSIONS,
    HeadTemporaryManagerOperatorRights1791851000000,
} from '../../migrations/1791851000000-head-temporary-manager-operator-rights';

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
    it('the list is exactly what manager and operator hold and the head lacks', () => {
        const union = [...new Set([...codes('manager'), ...codes('operator')])];
        expect(HEAD_TEMPORARY_PERMISSIONS.slice().sort()).toEqual(
            union.filter(p => !headBase.includes(p)).sort(),
        );
    });

    it('up gives the head the union once and leaves other roles alone', async () => {
        await migrate('up');
        await migrate('up');
        const head = await permissionsOf('department-head');
        for (const p of [...codes('manager'), ...codes('operator'), ...headBase])
            expect(head).toContain(p);
        expect(head.filter(p => p === 'CreatePartner')).toHaveLength(1);
        expect(await permissionsOf('manager')).toEqual(codes('manager'));
    });

    it('down returns the head to its own rights', async () => {
        await migrate('down');
        expect(await permissionsOf('department-head')).toEqual(['Authenticated', ...headBase]);
    });
});
