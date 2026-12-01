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
    @Column({ type: 'varchar', nullable: true }) erpGroupLabel!: string | null;
}

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
}

@Entity('counterparty_group_erp')
class TestGroup {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar', nullable: true }) parentId!: string | null;
}

const { schema, extra } = testSchemaOptions('counterparty_group_suggest');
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
        entities: [TestCounterparty, TestCustomer, TestGroup],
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
    await dataSource.getRepository(TestGroup).clear();
    await dataSource.getRepository(TestGroup).save([
        { erpId: 'g-root', name: 'Wholesale', parentId: null },
        { erpId: 'g-child', name: 'Dealers', parentId: 'g-root' },
        { erpId: 'g-leaf', name: 'Region A', parentId: 'g-child' },
        { erpId: 'g-empty', name: 'Unused', parentId: null },
        { erpId: 'g-loop-a', name: 'Loop A', parentId: 'g-loop-b' },
        { erpId: 'g-loop-b', name: 'Loop B', parentId: 'g-loop-a' },
    ]);
    const labels = ['g-root', 'g-child', 'g-child', 'g-leaf', 'g-leaf', 'g-loop-a', 'orphan', null];
    await dataSource.getRepository(TestCounterparty).save(
        labels.map((label, i) => ({
            erpId: `e-${i}`,
            legalName: 'L',
            shortName: `Name ${i}`,
            branchId: i < 4 ? 'branch-a' : 'branch-b',
            erpGroupLabel: label,
        })),
    );
});

const group = (prefix = '', limit?: number): Promise<string[]> =>
    suggestions.suggest(ctx, 'shortName', prefix, limit, true);

describe('counterparty group suggestions show the hierarchy and subtree counts', () => {
    it('lists each group with its ancestor path and the whole subtree size, once per counterparty', async () => {
        expect(await group()).toEqual([
            'g-loop-b:Loop A / Loop B (1)',
            'g-loop-a:Loop B / Loop A (1)',
            'orphan:orphan (1)',
            'g-root:Wholesale (5)',
            'g-child:Wholesale / Dealers (4)',
            'g-leaf:Wholesale / Dealers / Region A (2)',
        ]);
    });

    it('omits groups with no counterparty in the subtree, and survives a parent cycle', async () => {
        expect((await group()).some(t => t.startsWith('g-empty'))).toBe(false);
        expect((await group('loop')).length).toBe(2);
    });

    it('matches the typed text anywhere in the path, so a parent name also finds its subgroups', async () => {
        expect(await group('dealers')).toEqual([
            'g-child:Wholesale / Dealers (4)',
            'g-leaf:Wholesale / Dealers / Region A (2)',
        ]);
        expect(await group('100%')).toEqual([]);
    });

    it('counts only the counterparties the caller may list, and honours the limit', async () => {
        scope = { kind: 'department', branchId: 'branch-a' };
        expect(await group()).toEqual([
            'g-root:Wholesale (4)',
            'g-child:Wholesale / Dealers (3)',
            'g-leaf:Wholesale / Dealers / Region A (1)',
        ]);
        scope = { kind: 'all' };
        expect(await group('', 2)).toHaveLength(2);
    });
});
