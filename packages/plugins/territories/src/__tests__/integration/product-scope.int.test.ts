import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RequestContext } from '@vendure/core';
import { createTestConnection, dropTestSchema, testRequestContext } from 'shared';

import type { ProductScopeRuleInput } from '../../product-scope/product-scope-types';
import { ProductScopeReadService } from '../../product-scope/product-scope-read.service';
import { ProductScopeService } from '../../product-scope/product-scope.service';
import { createFixtureDatabase } from './fixture-db';

// Real Postgres: lifecycle, immutability, one published version, concurrent publish, resolve at dates.
let service: ProductScopeService;
let read: ProductScopeReadService;
let schemaName: string;
let dataSource: Awaited<ReturnType<typeof createFixtureDatabase>>['dataSource'];
const ctx = { ...testRequestContext, userHasPermissions: () => true } as unknown as RequestContext;
const brand = (id: number): ProductScopeRuleInput[] => [
    { exclude: false, kind: 'brand', ids: [id] },
];

beforeAll(async () => {
    const db = await createFixtureDatabase('product_scope', false, false);
    schemaName = db.schema;
    dataSource = db.dataSource;
    const connection = createTestConnection(dataSource, { lockScope: schemaName });
    let n = 0;
    const numbering = { next: async () => `001${String(++n).padStart(7, '0')}` } as never;
    service = new ProductScopeService(connection, numbering);
    read = new ProductScopeReadService(connection);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE "product_scope_version", "product_scope" RESTART IDENTITY');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schemaName);
});

describe('product scope lifecycle', () => {
    it('creates a scope with a number, a uuid and an empty draft', async () => {
        const uuid = await service.create(ctx, ' Spring range ');
        const view = await read.byUuid(ctx, uuid);
        expect(view).toMatchObject({ name: 'Spring range', status: 'active', draftVersion: 1 });
        expect(view?.number).toMatch(/^\d+$/);
        expect(view?.publishedVersion).toBeNull();
    });

    it('publishes the draft, keeps it immutable and edits through a new cloned draft', async () => {
        const uuid = await service.create(ctx, 'A');
        await service.saveDraft(ctx, uuid, brand(1), 'first');
        await service.publish(ctx, uuid, 1);
        const cloned = await service.saveDraft(ctx, uuid, null, null);
        const view = await read.byUuid(ctx, cloned);
        expect(view?.draftVersion).toBe(2);
        expect(view?.versions.find(v => v.version === 2)?.rules).toEqual(
            view?.versions.find(v => v.version === 1)?.rules,
        );
        await service.saveDraft(ctx, uuid, brand(2), null);
        const after = await read.byUuid(ctx, uuid);
        expect(after?.versions.find(v => v.version === 1)?.rules[0].filter).toEqual({
            manufacturerIds: [1],
        });
        expect(after?.versions.find(v => v.version === 2)?.rules[0].filter).toEqual({
            manufacturerIds: [2],
        });
    });

    it('updates only the note of the open draft when no rows are sent, and keeps it when no note is sent', async () => {
        const uuid = await service.create(ctx, 'A');
        await service.saveDraft(ctx, uuid, brand(1), 'first');
        await service.saveDraft(ctx, uuid, null, 'second');
        let draft = (await read.byUuid(ctx, uuid))?.versions[0];
        expect(draft).toMatchObject({ note: 'second' });
        expect(draft?.rules[0].filter).toEqual({ manufacturerIds: [1] });
        await service.saveDraft(ctx, uuid, null, null);
        draft = (await read.byUuid(ctx, uuid))?.versions[0];
        expect(draft?.note).toBe('second');
    });

    it('keeps one published version: the next publish retires the previous one', async () => {
        const uuid = await service.create(ctx, 'A');
        await service.saveDraft(ctx, uuid, brand(1), null);
        await service.publish(ctx, uuid, 1);
        await service.saveDraft(ctx, uuid, brand(2), null);
        await service.publish(ctx, uuid, 2);
        const states = (await read.byUuid(ctx, uuid))?.versions.map(v => [v.version, v.state]);
        expect(states).toEqual([
            [2, 'published'],
            [1, 'retired'],
        ]);
    });

    it('refuses a publish with no draft, a stale version, an empty scope and a retired scope', async () => {
        const uuid = await service.create(ctx, 'A');
        await expect(service.publish(ctx, uuid, 1)).rejects.toThrow(/draft changed|include/i);
        await service.saveDraft(ctx, uuid, brand(1), null);
        await expect(service.publish(ctx, uuid, 5)).rejects.toThrow(/changed/i);
        await service.publish(ctx, uuid, 1);
        await expect(service.publish(ctx, uuid, 1)).rejects.toThrow(/no draft/i);
        await service.retire(ctx, uuid);
        await expect(service.saveDraft(ctx, uuid, brand(2), null)).rejects.toThrow(/retired/i);
        await expect(service.saveDraft(ctx, 'nope', brand(2), null)).rejects.toThrow(/not found/i);
    });

    it('lets exactly one of two concurrent publishes win and never leaves two published rows', async () => {
        const uuid = await service.create(ctx, 'A');
        await service.saveDraft(ctx, uuid, brand(1), null);
        const results = await Promise.allSettled([
            service.publish(ctx, uuid, 1),
            service.publish(ctx, uuid, 1),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const [{ count }] = await dataSource.query(
            `SELECT count(*)::int AS count FROM "product_scope_version" WHERE "state" = 'published'`,
        );
        expect(count).toBe(1);
    });

    it('resolves the rules in force on a date, also for a retired scope', async () => {
        const uuid = await service.create(ctx, 'A');
        await service.saveDraft(ctx, uuid, brand(1), null);
        await service.publish(ctx, uuid, 1);
        await dataSource.query(
            `UPDATE "product_scope_version" SET "validFrom" = '2026-01-01' WHERE "version" = 1`,
        );
        await service.saveDraft(ctx, uuid, brand(2), null);
        await service.publish(ctx, uuid, 2);
        await dataSource.query(
            `UPDATE "product_scope_version" SET "validTo" = '2026-03-01' WHERE "version" = 1`,
        );
        await dataSource.query(
            `UPDATE "product_scope_version" SET "validFrom" = '2026-03-01' WHERE "version" = 2`,
        );
        const at = (day: string): ReturnType<typeof read.resolve> => read.resolve(ctx, uuid, day);
        expect((await at('2026-02-01'))?.rules[0].filter).toEqual({ manufacturerIds: [1] });
        expect((await at('2026-03-01'))?.rules[0].filter).toEqual({ manufacturerIds: [2] });
        expect(await at('2025-12-31')).toBeNull();
        await service.retire(ctx, uuid);
        expect((await at('2026-02-01'))?.version).toBe(1);
        expect(await read.resolve(ctx, 'missing', '2026-02-01')).toBeNull();
    });

    it('lists by name or number with the shared filter and paging', async () => {
        await service.create(ctx, 'Alpha range');
        await service.create(ctx, 'Beta range');
        const found = await read.list(ctx, { search: 'alpha' });
        expect(found.items.map(i => i.name)).toEqual(['Alpha range']);
        const filtered = await read.list(ctx, {
            filter: { name: { contains: 'Beta' } },
            sort: { name: 'ASC' },
        });
        expect(filtered.totalItems).toBe(1);
        const page = await read.list(ctx, { take: 1, skip: 1, sort: { name: 'ASC' } });
        expect(page.items.map(i => i.name)).toEqual(['Beta range']);
        expect(page.totalItems).toBe(2);
    });
});
