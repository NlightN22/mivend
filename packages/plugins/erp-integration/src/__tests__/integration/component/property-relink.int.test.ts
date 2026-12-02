import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ErpProperty } from '../../../entities/erp-property.entity';
import { ErpPropertyRelinkQueue } from '../../../entities/erp-property-relink-queue.entity';
import { ErpPropertyValue } from '../../../entities/erp-property-value.entity';
import { ErpPropertyValueSet } from '../../../entities/erp-property-value-set.entity';
import { pairKey } from '../../../characteristic-facet.service';
import { PropertyFacetLinkService } from '../../../property-facet-link.service';
import { PropertyRelinkQueueService } from '../../../property-relink-queue.service';
import type { FacetPair } from '../../../property-facet-resolver';

// Real Postgres with stand-in product and facet tables: the link diff, its lock and the queue.
const ctx = testRequestContext;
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

function services() {
    const connection = createTestConnection(dataSource);
    const links = new PropertyFacetLinkService(connection, facets as never);
    return { links, queue: new PropertyRelinkQueueService(connection, links) };
}

const linked = async (): Promise<number[]> =>
    (
        await dataSource.query(
            `SELECT "facetValueId" FROM product_facet_values_facet_value WHERE "productId" = 1 ORDER BY 1`,
        )
    ).map((r: { facetValueId: number }) => r.facetValueId);

async function storeSet(ownerId: string, rows: ErpPropertyValueSet['rows']): Promise<void> {
    await dataSource
        .getRepository(ErpPropertyValueSet)
        .upsert({ ownerId, ownerType: null, rows }, ['ownerId']);
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ErpProperty, ErpPropertyValue, ErpPropertyValueSet, ErpPropertyRelinkQueue],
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

afterEach(async () => {
    for (const table of [
        'erp_property_relink_queue',
        'erp_property_value_set',
        'erp_property_value',
        'erp_property',
    ]) {
        await dataSource.query(`DELETE FROM ${table}`);
    }
    await dataSource.query(`DELETE FROM product_facet_values_facet_value`);
    await dataSource.query(`DELETE FROM facet_value`);
    await dataSource.query(`DELETE FROM facet`);
    await dataSource.query(`DELETE FROM product`);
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
        .getRepository(ErpProperty)
        .save({ entityId: 'p1', name: 'Type', isActive: true });
    await dataSource.getRepository(ErpPropertyValue).save([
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

    it('does nothing for an owner without a stored set or without a product', async () => {
        await seedCatalog();
        const { links } = services();
        await links.relinkOwner(ctx, 'owner-1');
        await storeSet('ghost', [{ propertyId: 'p1', valueId: 'vA' }]);
        await links.relinkOwner(ctx, 'ghost');
        expect(await linked()).toEqual([]);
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

describe('PropertyRelinkQueueService (real Postgres)', () => {
    it('queues each referencing owner once however many events arrive', async () => {
        await seedCatalog();
        const { queue } = services();
        for (const owner of ['o1', 'o2', 'o3']) {
            await storeSet(owner, [{ propertyId: 'p1', valueId: 'vA' }]);
        }
        await storeSet('other', [{ propertyId: 'p1', valueId: 'vB' }]);
        for (let i = 0; i < 1000; i++) await queue.enqueueValue(ctx, 'vA');
        const rows = await dataSource.getRepository(ErpPropertyRelinkQueue).find();
        expect(rows.map(r => r.ownerId).sort()).toEqual(['o1', 'o2', 'o3']);
    });

    it('queues owners through the multiple values a changed value belongs to', async () => {
        await seedCatalog();
        await dataSource.getRepository(ErpPropertyValue).save({
            entityId: 'm',
            propertyId: null,
            name: 'M',
            isActive: true,
            memberIds: ['vA'],
        });
        const { queue } = services();
        await storeSet('via-multiple', [{ propertyId: 'p1', valueId: 'm' }]);
        await queue.enqueueValue(ctx, 'vA');
        const rows = await dataSource.getRepository(ErpPropertyRelinkQueue).find();
        expect(rows.map(r => r.ownerId)).toEqual(['via-multiple']);
    });

    it('drains in batches, deletes the done rows and keeps a failed one queued', async () => {
        await seedCatalog();
        const { queue } = services();
        await storeSet('owner-1', [{ propertyId: 'p1', valueId: 'vA' }]);
        await storeSet('ghost', [{ propertyId: 'p1', valueId: 'vA' }]);
        await queue.enqueueValue(ctx, 'vA');

        expect(await queue.drain(ctx, 1)).toBe(1);
        expect(await dataSource.getRepository(ErpPropertyRelinkQueue).count()).toBe(1);
        expect(await queue.drain(ctx)).toBe(1);
        expect(await dataSource.getRepository(ErpPropertyRelinkQueue).count()).toBe(0);
        expect(await linked()).toEqual([1]);
    });

    it('skips an owner that keeps failing in the next batch so the rest still drain', async () => {
        await seedCatalog();
        const connection = createTestConnection(dataSource);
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

        const left = await dataSource.getRepository(ErpPropertyRelinkQueue).find();
        expect(left.map(r => [r.ownerId, r.attempts])).toEqual([['bad', 1]]);
    });

    it('keeps a row that was queued again while its owner was being relinked', async () => {
        await seedCatalog();
        const connection = createTestConnection(dataSource);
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

        expect(await dataSource.getRepository(ErpPropertyRelinkQueue).count()).toBe(1);
    });
});
