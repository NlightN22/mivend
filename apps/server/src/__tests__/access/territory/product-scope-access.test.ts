import { Client } from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { testDbConnection } from '../harness/test-database';

const LIST = `query { productScopes(options: { take: 5 }) { totalItems items { uuid number name } } }`;
const ONE = `query($u: String!) { productScope(uuid: $u) { uuid number status draftVersion versions { version state rules { kind ids } } } }`;
const CREATE = `mutation($n: String!) { createProductScope(name: $n) { uuid number } }`;
const SAVE = `mutation($u: String!, $r: [ProductScopeRuleInput!]) { saveProductScopeDraft(scopeUuid: $u, rules: $r) { draftVersion } }`;
const PUBLISH = `mutation($u: String!, $v: Int!) { publishProductScopeVersion(scopeUuid: $u, version: $v) { publishedVersion } }`;
const RETIRE = `mutation($u: String!) { retireProductScope(scopeUuid: $u) { status } }`;

const name = `access probe ${Math.random().toString(36).slice(2, 8)}`;

afterAll(async () => {
    const client = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await client.connect();
    try {
        await client.query(
            `DELETE FROM "product_scope_version" WHERE "scopeId" IN (SELECT id FROM "product_scope" WHERE name = $1)`,
            [name],
        );
        await client.query(`DELETE FROM "product_scope" WHERE name = $1`, [name]);
    } finally {
        await client.end();
    }
});

describe('product scopes (territory rights)', () => {
    it('a role without ReadTerritories is refused every read and write', async () => {
        const token = await staffToken('operator-a');
        for (const [query, variables] of [
            [LIST, undefined],
            [ONE, { u: '00000000-0000-4000-8000-000000000000' }],
            [CREATE, { n: name }],
            [RETIRE, { u: '00000000-0000-4000-8000-000000000000' }],
        ] as const) {
            expect((await admin(token, query, variables)).errors.join()).toMatch(DENIED);
        }
    });

    it('a reader without EditTerritories reads the directory but cannot change it', async () => {
        const token = await staffToken('manager-a');
        expect((await admin(token, LIST)).errors).toEqual([]);
        expect((await admin(token, CREATE, { n: name })).errors.join()).toMatch(DENIED);
    });

    it('an editor creates, drafts, publishes and retires; ids stay numbers in the rows', async () => {
        const token = await staffToken('superadmin');
        const created = await admin<{ createProductScope: { uuid: string; number: string } }>(
            token,
            CREATE,
            { n: name },
        );
        expect(created.errors).toEqual([]);
        const { uuid, number } = created.data!.createProductScope;
        expect(number).toMatch(/^\d+$/);
        const rules = [{ exclude: false, kind: 'brand', ids: ['1'] }];
        expect((await admin(token, SAVE, { u: uuid, r: rules })).errors).toEqual([]);
        const published = await admin<{ publishProductScopeVersion: { publishedVersion: number } }>(
            token,
            PUBLISH,
            { u: uuid, v: 1 },
        );
        expect(published.data?.publishProductScopeVersion.publishedVersion).toBe(1);
        const read = await admin<{ productScope: { versions: { rules: { ids: string[] }[] }[] } }>(
            token,
            ONE,
            { u: uuid },
        );
        expect(read.data?.productScope.versions[0].rules[0].ids).toEqual(['1']);
        const bad = await admin(token, SAVE, {
            u: uuid,
            r: [{ exclude: true, kind: 'sku', ids: ['2'] }],
        });
        expect(bad.errors.join()).toMatch(/include/i);
        expect((await admin(token, RETIRE, { u: uuid })).errors).toEqual([]);
        expect((await admin(token, SAVE, { u: uuid, r: rules })).errors.join()).toMatch(/retired/i);
    });
});
