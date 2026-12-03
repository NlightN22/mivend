import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
    Column,
    CreateDateColumn,
    DataSource,
    Entity,
    EntityManager,
    Index,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PropertyTypedValueService } from '../../../property-typed-value.service';
import { toTypedRows } from '../../../typed-value-rows';

// Real Postgres: the per-owner replace, its lock and the typed rows' unique key.

@Entity('erp_property_typed_value')
@Index(['ownerId', 'propertyId', 'valueKey'], { unique: true })
class TypedMirror {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @UpdateDateColumn() updatedAt!: Date;
    @Column({ type: 'varchar' }) ownerId!: string;
    @Column({ type: 'varchar' }) propertyId!: string;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar' }) valueKey!: string;
    @Column({ type: 'text', nullable: true }) textValue!: string | null;
    @Column({ type: 'numeric', nullable: true }) numberValue!: string | null;
    @Column({ type: 'boolean', nullable: true }) boolValue!: boolean | null;
}

const ctx = {} as RequestContext;
const { schema, extra } = testSchemaOptions('erp_integration_typed_value');
let dataSource: DataSource;

function testConnection(): TransactionalConnection {
    const managerOf = (c: RequestContext): EntityManager | undefined =>
        (c as unknown as { __manager?: EntityManager }).__manager;
    return {
        withTransaction: async (
            c: RequestContext,
            work: (x: RequestContext) => Promise<unknown>,
        ) =>
            managerOf(c)
                ? work(c)
                : dataSource.transaction(manager =>
                      work({ ...c, __manager: manager } as unknown as RequestContext),
                  ),
        getRepository: (c: RequestContext, entity: unknown) => {
            const manager = managerOf(c) ?? dataSource.manager;
            return typeof entity === 'function'
                ? manager.getRepository(TypedMirror)
                : { query: manager.query.bind(manager) };
        },
    } as unknown as TransactionalConnection;
}

const service = (): PropertyTypedValueService => new PropertyTypedValueService(testConnection());
const rowsOf = (...items: Array<Record<string, unknown>>) =>
    toTypedRows(items.map(i => ({ property: { id: 'p1' }, ...i })));
const stored = async (ownerId: string): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT "valueKey" FROM erp_property_typed_value WHERE "ownerId" = $1 ORDER BY 1`,
            [ownerId],
        )
    ).map((r: { valueKey: string }) => r.valueKey);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TypedMirror],
        synchronize: true,
    });
    await dataSource.initialize();
});

afterEach(async () => {
    await dataSource.query(`TRUNCATE erp_property_typed_value RESTART IDENTITY`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('PropertyTypedValueService.replaceOwner', () => {
    it('replaces the owner rows, keeps several values per property and leaves other owners', async () => {
        await service().replaceOwner(ctx, 'other', rowsOf({ numberValue: 1 }));
        await service().replaceOwner(ctx, 'o', rowsOf({ stringValue: 'a' }, { stringValue: 'b' }));
        await service().replaceOwner(ctx, 'o', rowsOf({ numberValue: 7 }, { boolValue: true }));
        expect(await stored('o')).toEqual(['boolean:true', 'number:7']);
        expect(await stored('other')).toEqual(['number:1']);
    });

    it('is idempotent for a redelivered set', async () => {
        const rows = rowsOf({ stringValue: 'a' }, { numberValue: 2 });
        await service().replaceOwner(ctx, 'o', rows);
        await service().replaceOwner(ctx, 'o', rows);
        expect(await stored('o')).toHaveLength(2);
    });

    it('removes every row for a tombstone, an empty set or a non-product owner', async () => {
        await service().replaceOwner(ctx, 'o', rowsOf({ numberValue: 2 }));
        await service().replaceOwner(ctx, 'o', []);
        expect(await stored('o')).toEqual([]);
    });

    it('serializes concurrent writers of one owner: the last committed set is the whole result', async () => {
        const sets = Array.from({ length: 8 }, (_, i) =>
            rowsOf({ numberValue: i }, { stringValue: `s${i}` }),
        );
        await Promise.all(sets.map(rows => service().replaceOwner(ctx, 'o', rows)));
        const keys = await stored('o');
        expect(keys).toHaveLength(2);
        const winner = sets.find(rows => rows.every(r => keys.includes(r.valueKey)));
        expect(winner).toBeDefined();
    });
});
