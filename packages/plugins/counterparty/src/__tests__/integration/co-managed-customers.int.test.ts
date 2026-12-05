import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { CoManagedCustomersService } from '../../co-managed-customers.service';

@Entity('counterparty_erp')
class TestMirror {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', unique: true }) erpId!: string;
    @Column({ type: 'varchar', nullable: true }) managerId!: string | null;
    @Column({ type: 'text', nullable: true }) managerIds!: string | null;
}

const { schema, extra } = testSchemaOptions('co_managed_customers');
let dataSource: DataSource;
let service: CoManagedCustomersService;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestMirror],
        synchronize: true,
    });
    await dataSource.initialize();
    const row = (erpId: string, managerId: string | null, managerIds: string[] | null) => ({
        erpId,
        managerId,
        managerIds: managerIds && JSON.stringify(managerIds),
    });
    await dataSource
        .getRepository(TestMirror)
        .save([
            row('main-only', 'm1', ['m1']),
            row('shared', 'm2', ['m2', 'm1', 'm1']),
            row('no-main', null, ['m1']),
            row('other', 'm3', ['m3']),
            row('list-not-sent', 'm1', null),
        ]);
    service = new CoManagedCustomersService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('co-managed customers', () => {
    it('lists once the customers a manager is on without being their main manager', async () => {
        const found = await service.of(testRequestContext, ['m1', 'm2', 'nobody']);
        expect([...found]).toEqual([
            ['m1', ['no-main', 'shared']],
            ['m2', []],
            ['nobody', []],
        ]);
    });
});
