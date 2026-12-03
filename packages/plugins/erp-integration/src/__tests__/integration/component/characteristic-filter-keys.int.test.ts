import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
    Column,
    CreateDateColumn,
    DataSource,
    Entity,
    Index,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    QUERY_TOO_LARGE_CODE,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CharacteristicFilterKeysService } from '../../../characteristic-filter-keys.service';

// Real Postgres: the aggregate, reference and sample SQL of the characteristicFilterKeys query.

@Entity('erp_property')
class PropertyMirror {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @UpdateDateColumn() updatedAt!: Date;
    @Index({ unique: true }) @Column({ type: 'varchar' }) entityId!: string;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
}

@Entity('erp_property_typed_value')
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
const { schema, extra } = testSchemaOptions('erp_integration_filter_keys');
let dataSource: DataSource;

const connection = (): TransactionalConnection =>
    ({
        getRepository: () => ({ query: dataSource.manager.query.bind(dataSource.manager) }),
    }) as unknown as TransactionalConnection;

const list = () => new CharacteristicFilterKeysService(connection()).list(ctx);

async function property(id: string, name: string, isActive = true): Promise<void> {
    await dataSource.query(
        `INSERT INTO erp_property ("entityId", name, "isActive") VALUES ($1, $2, $3)`,
        [id, name, isActive],
    );
}

async function typed(
    owner: string,
    propertyId: string,
    kind: string,
    value: string | number | boolean,
): Promise<void> {
    await dataSource.query(
        `INSERT INTO erp_property_typed_value ("ownerId", "propertyId", kind, "valueKey",
            "textValue", "numberValue", "boolValue") VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
            owner,
            propertyId,
            kind,
            `${kind}:${value}`,
            kind === 'text' ? value : null,
            kind === 'number' ? value : null,
            kind === 'boolean' ? value : null,
        ],
    );
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [PropertyMirror, TypedMirror],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE facet (id serial PRIMARY KEY, code varchar)`);
    await dataSource.query(`CREATE TABLE facet_value (id serial PRIMARY KEY, "facetId" int)`);
    await dataSource.query(
        `CREATE TABLE product_facet_values_facet_value ("productId" int, "facetValueId" int)`,
    );
});

afterEach(async () => {
    await dataSource.query(
        `TRUNCATE erp_property_typed_value, erp_property, product_facet_values_facet_value,
            facet_value, facet RESTART IDENTITY`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('CharacteristicFilterKeysService on Postgres', () => {
    it('infers kind, count, range and samples per key', async () => {
        await property('p-num', 'Weight');
        await property('p-bool', 'Flag');
        await property('p-booltext', 'Switch');
        await property('p-text', 'Note');
        await property('p-ref', 'Color');
        await property('p-off', 'Hidden', false);
        await property('p-same-a', 'Twin');
        await property('p-same-b', 'Twin');
        await typed('o1', 'p-num', 'number', 2.5);
        await typed('o2', 'p-num', 'number', 10);
        await typed('o1', 'p-bool', 'boolean', true);
        await typed('o1', 'p-booltext', 'text', 'true');
        await typed('o2', 'p-booltext', 'text', 'FALSE');
        for (const [i, v] of ['f', 'e', 'd', 'c', 'b', 'a'].entries())
            await typed(`o${i}`, 'p-text', 'text', v);
        await typed('o1', 'p-off', 'number', 1);
        await typed('o1', 'p-same-a', 'number', 1);
        await typed('o2', 'p-same-b', 'number', 4);
        await dataSource.query(
            `INSERT INTO facet (code) VALUES ('characteristic:Color'), ('other')`,
        );
        await dataSource.query(`INSERT INTO facet_value ("facetId") VALUES (1), (1)`);
        await dataSource.query(
            `INSERT INTO product_facet_values_facet_value VALUES (1, 1), (1, 2), (2, 2)`,
        );

        const byKey = new Map((await list()).map(k => [k.key, k]));
        expect(byKey.has('Hidden')).toBe(false);
        expect(byKey.get('Weight')).toMatchObject({ kind: 'number', count: 2, min: 2.5, max: 10 });
        expect(byKey.get('Twin')).toMatchObject({ kind: 'number', count: 2, min: 1, max: 4 });
        expect(byKey.get('Flag')).toMatchObject({ kind: 'boolean', count: 1, sampleValues: [] });
        expect(byKey.get('Switch')).toMatchObject({ kind: 'boolean', count: 2 });
        expect(byKey.get('Color')).toMatchObject({ kind: 'reference', count: 2 });
        expect(byKey.get('Note')).toMatchObject({
            kind: 'text',
            count: 6,
            sampleValues: ['a', 'b', 'c', 'd', 'e'],
        });
    });

    it('fails with QUERY_TOO_LARGE past the key ceiling', async () => {
        await dataSource.query(
            `INSERT INTO erp_property ("entityId", name) SELECT 'p' || g, 'k' || g FROM generate_series(1, 5001) g`,
        );
        await dataSource.query(
            `INSERT INTO erp_property_typed_value ("ownerId", "propertyId", kind, "valueKey", "boolValue")
             SELECT 'o', 'p' || g, 'boolean', 'boolean:true', true FROM generate_series(1, 5001) g`,
        );
        await expect(list()).rejects.toMatchObject({
            extensions: { code: QUERY_TOO_LARGE_CODE },
        });
    });
});
