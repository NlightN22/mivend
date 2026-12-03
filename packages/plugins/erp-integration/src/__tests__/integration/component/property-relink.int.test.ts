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

import type { PropertyValueSetRow } from '../../../entities/erp-property-value-set.entity';
import { pairKey } from '../../../characteristic-facet.service';
import { PropertyFacetLinkService } from '../../../property-facet-link.service';
import { PropertyLinkPatrolService } from '../../../property-link-patrol.service';
import { PropertyRelinkQueueService } from '../../../property-relink-queue.service';
import type { FacetPair } from '../../../property-facet-resolver';

// Real Postgres with stand-in product and facet tables: the link diff, its lock and the queue.

// VendureEntity needs a bootstrapped EntityIdStrategy, so plain mirrors on the real table shape
// stand in for the plugin entities (matched by class name in the connection shim below).
abstract class Base {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @UpdateDateColumn() updatedAt!: Date;
}

@Entity('erp_property')
class PropertyMirror extends Base {
    @Index({ unique: true }) @Column({ type: 'varchar' }) entityId!: string;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
}

@Entity('erp_property_value')
class ValueMirror extends Base {
    @Index({ unique: true }) @Column({ type: 'varchar' }) entityId!: string;
    @Column({ type: 'varchar', nullable: true }) propertyId!: string | null;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'jsonb', nullable: true }) memberIds!: string[] | null;
}

@Entity('erp_property_value_set')
class SetMirror extends Base {
    @Index({ unique: true }) @Column({ type: 'varchar' }) ownerId!: string;
    @Column({ type: 'varchar', nullable: true }) ownerType!: string | null;
    @Column({ type: 'jsonb' }) rows!: PropertyValueSetRow[];
}

@Entity('erp_property_relink_queue')
class QueueMirror extends Base {
    @Index({ unique: true }) @Column({ type: 'varchar' }) ownerId!: string;
    @Column({ type: 'int', default: 1 }) version!: number;
    @Column({ type: 'int', default: 0 }) attempts!: number;
    @Column({ type: 'timestamp', default: () => 'now()' }) nextAttemptAt!: Date;
}

const mirrors: Record<string, unknown> = {
    ErpProperty: PropertyMirror,
    ErpPropertyValue: ValueMirror,
    ErpPropertyValueSet: SetMirror,
    ErpPropertyRelinkQueue: QueueMirror,
};

const ctx = {} as RequestContext;
const { schema, extra } = testSchemaOptions('erp_integration_property_relink');
let dataSource: DataSource;

const facets = {
    forgetKnown: () => undefined,
    valueIds: async (_ctx: unknown, pairs: FacetPair[]) => {
        const ids = new Map<string, number>();
        for (const pair of pairs) {
            const [row] = await dataSource.query(
                `SELECT id FROM facet_value WHERE code = $1 AND "facetKey" = $2`,
                [pair.value, pair.key],
            );
            ids.set(pairKey(pair), row.id);
        }
        return ids;
    },
};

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
            const mirror =
                typeof entity === 'function'
                    ? mirrors[(entity as { name: string }).name]
                    : undefined;
            return mirror
                ? manager.getRepository(mirror as never)
                : { query: manager.query.bind(manager) };
        },
    } as unknown as TransactionalConnection;
}

function services(): { links: PropertyFacetLinkService; queue: PropertyRelinkQueueService } {
    const connection = testConnection();
    const links = new PropertyFacetLinkService(connection, facets as never);
    return { links, queue: new PropertyRelinkQueueService(connection, links) };
}

const linked = async (): Promise<number[]> =>
    (
        await dataSource.query(
            `SELECT "facetValueId" FROM product_facet_values_facet_value WHERE "productId" = 1 ORDER BY 1`,
        )
    ).map((r: { facetValueId: number }) => r.facetValueId);

async function storeSet(ownerId: string, rows: PropertyValueSetRow[]): Promise<void> {
    await dataSource
        .getRepository(SetMirror)
        .upsert({ ownerId, ownerType: null, rows }, ['ownerId']);
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [PropertyMirror, ValueMirror, SetMirror, QueueMirror],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE product (id serial PRIMARY KEY, "customFieldsExternalid" varchar)`,
    );
    await dataSource.query(`CREATE TABLE facet (id serial PRIMARY KEY, code varchar)`);
    await dataSource.query(
        `CREATE TABLE facet_value (id serial PRIMARY KEY, "facetId" int, code varchar, "facetKey" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE product_facet_values_facet_value ("productId" int, "facetValueId" int, PRIMARY KEY ("productId", "facetValueId"))`,
    );
});

// The tests read fixed ids (product 1, facet values 1 and 2), so every test restarts the sequences.
afterEach(async () => {
    await dataSource.query(
        `TRUNCATE erp_property_relink_queue, erp_property_value_set, erp_property_value, erp_property,
            product_facet_values_facet_value, facet_value, facet, product RESTART IDENTITY`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function seedCatalog(): Promise<void> {
    await dataSource.query(`INSERT INTO product ("customFieldsExternalid") VALUES ('owner-1')`);
    await dataSource.query(`INSERT INTO facet (code) VALUES ('characteristic:Type')`);
    await dataSource.query(
        `INSERT INTO facet_value ("facetId", code, "facetKey") VALUES (1, 'A', 'Type'), (1, 'B', 'Type')`,
    );
    await dataSource
        .getRepository(PropertyMirror)
        .save({ entityId: 'p1', name: 'Type', isActive: true });
    await dataSource.getRepository(ValueMirror).save([
        { entityId: 'vA', propertyId: 'p1', name: 'A', isActive: true, memberIds: null },
        { entityId: 'vB', propertyId: 'p1', name: 'B', isActive: true, memberIds: null },
    ]);
}

describe('PropertyFacetLinkService.relinkOwner (real Postgres)', () => {
    it('links the resolved values, is a no-op when nothing changed and unlinks stale ones', async () => {
        await seedCatalog();
        const { links } = services();
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await links.relinkOwner(ctx, 'owner-1');
        await links.relinkOwner(ctx, 'owner-1');
        expect(await linked()).toEqual([1]);

        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vB' }]);
        await links.relinkOwner(ctx, 'owner-1');
        expect(await linked()).toEqual([2]);
    });

    it('clears the links of an owner whose set is gone and ignores an owner without a product', async () => {
        await seedCatalog();
        const { links } = services();
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await links.relinkOwner(ctx, 'owner-1');
        await dataSource.query(`DELETE FROM erp_property_value_set`);
        expect(await links.relinkOwner(ctx, 'owner-1')).toBe(1);
        expect(await linked()).toEqual([]);
        await storeSet('ghost', [{ propertyId: 'p1', valueId: 'vA' }]);
        expect(await links.relinkOwner(ctx, 'ghost')).toBe(0);
    });

    it('leaves exactly the desired links when relinks of one owner run concurrently', async () => {
        await seedCatalog();
        const { links } = services();
        await storeSet('owner-1', [
            { propertyId: 'p1', valueId: 'vA' },
            { propertyId: 'p1', valueId: 'vB' },
        ]);
        await Promise.all(Array.from({ length: 8 }, () => links.relinkOwner(ctx, 'owner-1')));
        expect(await linked()).toEqual([1, 2]);
    });

    it('ends with the latest set when a set change races a relink', async () => {
        await seedCatalog();
        const { links } = services();
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await Promise.all([
            links.relinkOwner(ctx, 'owner-1'),
            storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vB' }]).then(() =>
                links.relinkOwner(ctx, 'owner-1'),
            ),
        ]);
        expect(await linked()).toEqual([2]);
    });
});

describe('PropertyLinkPatrolService (real Postgres)', () => {
    it('repairs a missing and an extra link, then reports nothing on the next cycle', async () => {
        await seedCatalog();
        const { links } = services();
        const patrol = new PropertyLinkPatrolService(testConnection(), links);
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await dataSource.query(`INSERT INTO product_facet_values_facet_value VALUES (1, 2)`);
        expect(await patrol.patrol(ctx)).toBe(2);
        expect(await linked()).toEqual([1]);
        expect(await patrol.patrol(ctx)).toBe(0);
    });

    it('skips an owner whose relink throws and still repairs the following owners', async () => {
        await seedCatalog();
        const real = services().links;
        const flaky = {
            relinkOwner: (c: RequestContext, id: string) =>
                id === 'bad' ? Promise.reject(new Error('boom')) : real.relinkOwner(c, id),
        };
        const patrol = new PropertyLinkPatrolService(testConnection(), flaky as never);
        await storeSet('bad', [{ propertyId: 'p1', valueId: 'vB' }]);
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        expect(await patrol.patrol(ctx)).toBe(1);
        expect(await linked()).toEqual([1]);
    });

    it('walks the sets in slices of the given size', async () => {
        await seedCatalog();
        await dataSource.query(`INSERT INTO product ("customFieldsExternalid") VALUES ('owner-2')`);
        const patrol = new PropertyLinkPatrolService(testConnection(), services().links);
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await storeSet('owner-2', [{ propertyId: 'p1', valueId: 'vB' }]);
        expect(await patrol.patrol(ctx, 1)).toBe(1);
        expect(await patrol.patrol(ctx, 1)).toBe(1);
        expect(await patrol.patrol(ctx, 1)).toBe(0);
    });

    it('removes characteristic links of a product with no set and keeps other facets', async () => {
        await seedCatalog();
        await dataSource.query(`INSERT INTO facet (code) VALUES ('manufacturer')`);
        await dataSource.query(
            `INSERT INTO facet_value ("facetId", code, "facetKey") VALUES (2, 'm1', null)`,
        );
        await dataSource.query(
            `INSERT INTO product_facet_values_facet_value VALUES (1, 1), (1, 3)`,
        );
        const patrol = new PropertyLinkPatrolService(testConnection(), services().links);
        await patrol.patrol(ctx);
        expect(await linked()).toEqual([3]);
    });
});

describe('PropertyRelinkQueueService (real Postgres)', () => {
    it('queues each referencing owner once however many events arrive', async () => {
        await seedCatalog();
        const { queue } = services();
        for (const owner of ['o1', 'o2', 'o3']) {
            await storeSet(owner, [{ propertyId: 'p1', valueId: 'vA' }]);
        }
        await storeSet('other', [{ propertyId: 'p1', valueId: 'vB' }]);
        for (let i = 0; i < 1000; i++) await queue.enqueueValue(ctx, 'vA');
        const rows = await dataSource.getRepository(QueueMirror).find();
        expect(rows.map(r => r.ownerId).sort()).toEqual(['o1', 'o2', 'o3']);
    });

    it('queues owners through the multiple values a changed value belongs to', async () => {
        await seedCatalog();
        await dataSource.getRepository(ValueMirror).save({
            entityId: 'm',
            propertyId: null,
            name: 'M',
            isActive: true,
            memberIds: ['vA'],
        });
        const { queue } = services();
        await storeSet('via-multiple', [{ propertyId: 'p1', valueId: 'm' }]);
        await queue.enqueueValue(ctx, 'vA');
        const rows = await dataSource.getRepository(QueueMirror).find();
        expect(rows.map(r => r.ownerId)).toEqual(['via-multiple']);
    });

    it('drains in batches, deletes the done rows and keeps a failed one queued', async () => {
        await seedCatalog();
        const { queue } = services();
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await storeSet('ghost', [{ propertyId: 'p1', valueId: 'vA' }]);
        await queue.enqueueValue(ctx, 'vA');

        expect(await queue.drain(ctx, 1)).toBe(1);
        expect(await dataSource.getRepository(QueueMirror).count()).toBe(1);
        expect(await queue.drain(ctx)).toBe(1);
        expect(await dataSource.getRepository(QueueMirror).count()).toBe(0);
        expect(await linked()).toEqual([1]);
    });

    it('skips an owner that keeps failing in the next batch so the rest still drain', async () => {
        await seedCatalog();
        const connection = testConnection();
        const links = {
            relinkOwner: async (_ctx: unknown, ownerId: string) => {
                if (ownerId === 'bad') throw new Error('boom');
            },
        };
        const queue = new PropertyRelinkQueueService(connection, links as never);
        for (const owner of ['bad', 'good-1', 'good-2']) {
            await storeSet(owner, [{ propertyId: 'p1', valueId: 'vA' }]);
        }
        await queue.enqueueValue(ctx, 'vA');

        const first = await queue.drain(ctx, 2);
        const second = await queue.drain(ctx, 2);
        expect(first + second).toBe(2);
        expect(await queue.drain(ctx, 2)).toBe(0);

        const left = await dataSource.getRepository(QueueMirror).find();
        expect(left.map(r => [r.ownerId, r.attempts])).toEqual([['bad', 1]]);
    });

    it('keeps a row that was queued again while its owner was being relinked', async () => {
        await seedCatalog();
        const connection = testConnection();
        const holder: { queue?: PropertyRelinkQueueService } = {};
        const links = {
            relinkOwner: async () => {
                await holder.queue!.enqueueValue(ctx, 'vA');
            },
        };
        holder.queue = new PropertyRelinkQueueService(connection, links as never);
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await holder.queue.enqueueValue(ctx, 'vA');

        await holder.queue.drain(ctx);

        expect(await dataSource.getRepository(QueueMirror).count()).toBe(1);
    });
});
