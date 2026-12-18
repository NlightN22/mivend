import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DepartmentHeadNoOrderConfirm1791811600000 } from '../../migrations/1791811600000-department-head-no-order-confirm';

const { schema, extra } = testSchemaOptions('department_head_no_order_confirm_migration');
let dataSource: DataSource;

const migrate = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new DepartmentHeadNoOrderConfirm1791811600000()[direction](runner);
    } finally {
        await runner.release();
    }
};

const permissionsOf = async (code: string): Promise<string> => {
    const rows: Array<{ permissions: string }> = await dataSource.query(
        `SELECT permissions FROM role WHERE code = $1`,
        [code],
    );
    return rows[0].permissions;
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
            ('department-head', 'Authenticated,ReadOrder,ConfirmOrder,ReadCustomer'),
            ('manager', 'ReadOrder,ConfirmOrder')`,
    );
    await migrate('up');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('department head loses order confirmation', () => {
    it('removes ConfirmOrder from department-head only, once', async () => {
        await migrate('up');
        expect(await permissionsOf('department-head')).toBe('Authenticated,ReadOrder,ReadCustomer');
        expect(await permissionsOf('manager')).toBe('ReadOrder,ConfirmOrder');
    });

    it('down restores the right once', async () => {
        await migrate('down');
        await migrate('down');
        expect(await permissionsOf('department-head')).toBe(
            'Authenticated,ReadOrder,ReadCustomer,ConfirmOrder',
        );
    });
});
