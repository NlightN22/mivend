import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { AccessScopeService } from '@mivend/plugin-access-control';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { createContactTables } from './contact-tables.fixture';

import { CounterpartyService } from '../../counterparty.service';
import { CounterpartySuggestService } from '../../counterparty-suggest.service';

// Stand-in tables (VendureEntity cannot run standalone), as in counterparty-bulk-matching.int.test.ts.
@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar' }) legalName!: string;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'varchar', nullable: true }) managerErpId!: string | null;
}

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
}

@Entity('administrator')
class TestAdministrator {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) firstName!: string;
    @Column({ type: 'varchar' }) lastName!: string;
    @Column({ type: 'varchar', nullable: true }) customFieldsErpid!: string | null;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
}

@Entity('erp_user')
class TestErpUser {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', nullable: true }) fullName!: string | null;
}

const { schema, extra } = testSchemaOptions('counterparty_manager_options');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let suggestions: CounterpartySuggestService;
let scope: { kind: string; branchId?: string } = { kind: 'all' };

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestCounterparty, TestCustomer, TestAdministrator, TestErpUser],
        synchronize: true,
    });
    await dataSource.initialize();
    await createContactTables(dataSource, 'int');
    const connection = {
        getRepository: () => dataSource.getRepository(TestCounterparty),
    } as unknown as TransactionalConnection;
    const accessScope = {
        resolveCounterpartyScope: vi.fn(async () => scope),
        managerClause: vi.fn(() => null),
    };
    const service = new CounterpartyService(
        connection,
        { update: vi.fn() } as never,
        { assignCustomerPriceTypeByCode: vi.fn() } as never,
        accessScope as unknown as AccessScopeService,
        { publish: vi.fn() } as never,
    );
    suggestions = new CounterpartySuggestService(service);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    scope = { kind: 'all' };
    await dataSource.getRepository(TestCounterparty).clear();
    await dataSource.getRepository(TestAdministrator).clear();
    await dataSource.getRepository(TestErpUser).clear();
    await dataSource.getRepository(TestAdministrator).save([
        { firstName: 'Ann', lastName: 'Linked', customFieldsErpid: 'm-admin', deletedAt: null },
        { firstName: 'Old', lastName: 'Gone', customFieldsErpid: 'm-erp', deletedAt: new Date() },
    ]);
    await dataSource.getRepository(TestErpUser).save([
        { erpId: 'm-erp', fullName: 'Bob Unlinked' },
        { erpId: 'm-admin', fullName: 'Ignored Because Admin Wins' },
    ]);
    const managers = ['m-admin', 'm-admin', 'm-erp', 'm-bare', '', null];
    await dataSource.getRepository(TestCounterparty).save(
        managers.map((manager, i) => ({
            erpId: `e-${i}`,
            legalName: 'L',
            shortName: `Name ${i}`,
            branchId: i < 3 ? 'branch-a' : 'branch-b',
            managerErpId: manager,
        })),
    );
});

describe('counterparty manager options list the managers the counterparties really have', () => {
    it('names a manager by the administrator, else the ERP user, else the id, once each, sorted by name', async () => {
        expect(await suggestions.managerOptions(ctx)).toEqual([
            { erpId: 'm-admin', name: 'Ann Linked' },
            { erpId: 'm-erp', name: 'Bob Unlinked' },
            { erpId: 'm-bare', name: 'm-bare' },
        ]);
    });

    it('lists only managers of the counterparties the caller may list', async () => {
        scope = { kind: 'department', branchId: 'branch-b' };
        expect(await suggestions.managerOptions(ctx)).toEqual([
            { erpId: 'm-bare', name: 'm-bare' },
        ]);
    });
});
