import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    installSearchKeyTriggers,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { TradingPointSuggestService } from '../../trading-point-suggest.service';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'varchar', nullable: true }) shortName!: string | null;
    @Column({ type: 'varchar', nullable: true }) legalName!: string | null;
    @Column({ type: 'varchar', nullable: true }) inn!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpGroupLabel!: string | null;
}

@Entity('trading_point')
class TestPoint {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) name!: string;
}

const { schema, extra } = testSchemaOptions('trading_point_suggest');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let service: TradingPointSuggestService;
let ids: Record<string, number>;
const visibleIdsSql = vi.fn();

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestCounterparty, TestPoint],
        synchronize: true,
    });
    await dataSource.initialize();
    await installSearchKeyTriggers(dataSource);
    const connection = {
        getRepository: () => dataSource.getRepository(TestPoint),
    } as unknown as TransactionalConnection;
    service = new TradingPointSuggestService(connection, { visibleIdsSql } as never);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.getRepository(TestPoint).clear();
    await dataSource.getRepository(TestCounterparty).clear();
    const owners = await dataSource.getRepository(TestCounterparty).save([
        { erpId: 'a', branchId: 'branch-a', shortName: 'Customer A' },
        { erpId: 'b', branchId: 'branch-b', shortName: 'Customer B' },
    ]);
    ids = { a: owners[0].id, b: owners[1].id };
    await dataSource.getRepository(TestPoint).save([
        { counterpartyId: String(ids.a), name: 'Central Store' },
        { counterpartyId: String(ids.a), name: 'Harbor Store' },
        { counterpartyId: String(ids.b), name: 'Central Depot' },
    ]);
    visibleIdsSql.mockResolvedValue(null);
});

const names = async (prefix: string): Promise<string[]> =>
    (await service.suggest(ctx, prefix)).map(p => p.name);

describe('trading point filter suggestions', () => {
    it('returns the internal id with the name, best prefix first', async () => {
        const rows = await service.suggest(ctx, 'cent');
        expect(rows.map(r => r.name)).toEqual([
            'Central Depot · Customer B',
            'Central Store · Customer A',
        ]);
        expect(rows.every(r => /^\d+$/.test(r.id))).toBe(true);
    });

    it('forgives the keyboard layout', async () => {
        expect(await names('сентрал')).toEqual([]);
        expect(await names('сутекфд')).toEqual([
            'Central Depot · Customer B',
            'Central Store · Customer A',
        ]);
    });

    it('lists the first names for an empty prefix and honours the limit', async () => {
        expect(await names('')).toHaveLength(3);
        expect(await service.suggest(ctx, '', 1)).toHaveLength(1);
    });

    it('stays inside the viewer scope', async () => {
        visibleIdsSql.mockResolvedValue({
            sql: `SELECT CAST(c.id AS text) FROM counterparty c WHERE c."branchId" = :scopeBranch`,
            params: { scopeBranch: 'branch-a' },
        });
        expect(await names('')).toEqual([
            'Central Store · Customer A',
            'Harbor Store · Customer A',
        ]);
        expect(await names('depot')).toEqual([]);
    });
});
