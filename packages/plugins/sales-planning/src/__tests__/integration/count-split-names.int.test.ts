import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { CountSplitNamesService } from '../../count-split-names.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the name queries of the split rows run against the master tables by ERP id.
let f: CompositionFixture;
let names: CountSplitNamesService;

beforeAll(async () => {
    f = await createCompositionFixture('count_split_names');
    await f.dataSource.query(`
        CREATE TABLE "manufacturer" ("id" serial PRIMARY KEY, "externalId" varchar NOT NULL, "name" varchar);
        CREATE TABLE "collection_translation" ("id" serial PRIMARY KEY, "slug" varchar NOT NULL, "name" varchar NOT NULL, "languageCode" varchar NOT NULL);
        INSERT INTO "manufacturer" ("externalId", "name") VALUES ('b1', 'Brand One'), ('b2', NULL);
        INSERT INTO "collection_translation" ("slug", "name", "languageCode")
            VALUES ('cat-k1', 'Category One', 'en'), ('cat-k1', 'Категория', 'ru'), ('other-k2', 'Not a category', 'en');
    `);
    names = new CountSplitNamesService(f.connection, {} as never);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('count split names', () => {
    it('names brands by ERP id and leaves out unknown and unnamed ones', async () => {
        const found = await names.of(f.ctx, 'brand', ['b1', 'b2', 'missing']);
        expect([...found]).toEqual([['b1', 'Brand One']]);
    });

    it('names categories by the ERP id of the category slug, one name per category', async () => {
        const found = await names.of(f.ctx, 'productCategory', ['k1', 'k2']);
        expect([...found]).toEqual([['k1', 'Category One']]);
    });

    it('asks nothing for no ids', async () => {
        expect((await names.of(f.ctx, 'brand', [])).size).toBe(0);
    });
});
