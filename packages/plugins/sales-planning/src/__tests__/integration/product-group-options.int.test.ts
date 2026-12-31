import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { productGroupsByIds } from '../../product-group-options';
import { SliceSubjectSourcesService } from '../../slice-subject-sources.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the category groups come back with their ancestor path and depth from the collection tree.
let f: CompositionFixture;
let sources: SliceSubjectSourcesService;

beforeAll(async () => {
    f = await createCompositionFixture('product_group_options');
    await f.dataSource.query(`
        CREATE TABLE "collection" ("id" serial PRIMARY KEY, "parentId" int);
        CREATE TABLE "collection_translation" ("id" serial PRIMARY KEY, "baseId" int NOT NULL, "slug" varchar NOT NULL, "name" varchar NOT NULL, "languageCode" varchar NOT NULL);
        INSERT INTO "collection" ("id", "parentId") VALUES (1, NULL), (2, 1), (3, 2), (4, 1), (5, 4), (6, 5), (7, 6);
        INSERT INTO "collection_translation" ("baseId", "slug", "name", "languageCode") VALUES
            (1, '__root_collection__', 'Root', 'en'),
            (2, 'cat-a', 'Parts', 'en'), (3, 'cat-b', 'Filters', 'en'),
            (4, 'cat-c', 'Oils', 'en'), (5, 'cat-d', 'Filters', 'en'),
            (6, 'cat-e', 'L2', 'en'), (7, 'cat-f', 'Deep % one', 'en'), (7, 'cat-f', 'Deep ru', 'ru');
    `);
    sources = new SliceSubjectSourcesService(f.connection);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('product group options', () => {
    it('tells apart one name at two levels by path and depth, root left out', async () => {
        const found = await sources.search(f.ctx, 'productGroup', 'filters', 20);
        expect(found).toEqual([
            { subjectId: '3', name: 'Filters', path: 'Parts', depth: 1 },
            { subjectId: '5', name: 'Filters', path: 'Oils', depth: 1 },
        ]);
    });

    it('returns a top-level group with an empty path and stops at the limit', async () => {
        expect(await sources.search(f.ctx, 'productGroup', 'parts', 20)).toEqual([
            { subjectId: '2', name: 'Parts', path: '', depth: 0 },
        ]);
        expect(await sources.search(f.ctx, 'productGroup', '', 2)).toHaveLength(2);
    });

    it('walks a deep chain once per group and treats the percent sign as text', async () => {
        const found = await sources.search(f.ctx, 'productGroup', '% one', 20);
        expect(found).toEqual([
            { subjectId: '7', name: 'Deep % one', path: 'Oils / Filters / L2', depth: 3 },
        ]);
    });

    it('resolves the path of the groups a set already holds, ignoring ids that are no group', async () => {
        const paths = await sources.paths(f.ctx, 'productGroup', ['3', '2', '999', 'x']);
        expect([...paths]).toEqual([
            ['3', { path: 'Parts', depth: 1 }],
            ['2', { path: '', depth: 0 }],
        ]);
        expect(await productGroupsByIds(f.connection, f.ctx, [])).toEqual([]);
        expect((await sources.paths(f.ctx, 'brand', ['3'])).size).toBe(0);
    });
});
