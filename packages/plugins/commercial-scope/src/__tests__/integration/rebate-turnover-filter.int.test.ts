import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RebateFactPort } from '@mivend/plugin-rebate';

import { RebateTurnoverFilterAdapter } from '../../rebate-turnover-filter.adapter';
import type { CriterionNode } from '../../types';
import { crit, ctxWith, openScopeDb, seedBase, tree, type ScopeDb } from './scope-fixture';

// Real Postgres: the saved scopes of a rebate document become the filter of its turnover.
let scopes: ScopeDb;
let adapter: RebateTurnoverFilterAdapter;
let partner: string;
const ctx = ctxWith();

beforeAll(async () => {
    scopes = await openScopeDb('scope_turnover_filter');
    await scopes.db.query(`ALTER TABLE partner ADD uuid uuid default gen_random_uuid();
        ALTER TABLE product ADD "customFieldsExternalid" varchar;
        CREATE TABLE manufacturer (id serial primary key, "externalId" varchar);
        CREATE TABLE collection_translation (id serial primary key, "baseId" int, slug varchar)`);
    adapter = new RebateTurnoverFilterAdapter(
        scopes.connection,
        scopes.saved,
        new RebateFactPort(),
    );
});
afterAll(async () => scopes.close());
beforeEach(async () => {
    await seedBase(scopes.db);
    await scopes.db.query(
        `TRUNCATE rebate_program, rebate_agreement, applicability_scope, scope_group, scope_criterion, scope_frozen_member,
            scope_history, manufacturer, collection_translation RESTART IDENTITY`,
    );
    await scopes.db.query(`UPDATE product SET "customFieldsExternalid" = 'p' || id`);
    await scopes.db.query(`INSERT INTO manufacturer (id, "externalId") VALUES (5, 'm5')`);
    await scopes.db.query(
        `INSERT INTO collection_translation ("baseId", slug) VALUES (100, 'cat-c100'), (101, 'sale')`,
    );
    [{ uuid: partner }] = await scopes.db.query(`SELECT uuid FROM partner WHERE id = 1`);
});

async function save(
    ownerType: 'rebate-agreement' | 'rebate-program',
    purpose: string,
    subjectType: 'product' | 'counterparty' | 'partner',
    criteria: CriterionNode[],
): Promise<{ owner: { kind: 'agreement' | 'program'; uuid: string }; scopeUuid: string }> {
    const uuid = randomUUID();
    const table = ownerType === 'rebate-program' ? 'rebate_program' : 'rebate_agreement';
    await scopes.db.query(`INSERT INTO ${table} (uuid, status) VALUES ($1, 'draft')`, [uuid]);
    const saved = await scopes.saver.save(ctx, {
        ownerType,
        ownerUuid: uuid,
        purpose,
        subjectType,
        tree: tree(criteria),
    });
    const kind = ownerType === 'rebate-program' ? 'program' : 'agreement';
    return { owner: { kind, uuid }, scopeUuid: saved.uuid };
}

describe('turnover filter of a rebate agreement', () => {
    it('restricts nothing without saved conditions', async () => {
        const owner = { kind: 'agreement' as const, uuid: randomUUID() };
        expect(await adapter.filter(ctx, owner, partner)).toEqual({
            counterpartyIds: null,
            include: [],
            exclude: [],
        });
    });

    it('takes the counterparties of the partner that match', async () => {
        const { owner } = await save('rebate-agreement', 'counterparties', 'counterparty', [
            crit('counterparty.member', 'in', ['2', '3']),
        ]);
        expect((await adapter.filter(ctx, owner, partner))?.counterpartyIds).toEqual([2]);
    });

    it('names goods by their ERP ids, also once frozen', async () => {
        const { owner, scopeUuid } = await save('rebate-agreement', 'goods', 'product', [
            crit('product.brand', 'in', ['5']),
            crit('product.category', 'in', ['100']),
        ]);
        expect((await adapter.filter(ctx, owner, partner))?.include).toEqual([
            { manufacturerIds: ['m5'], productCategoryIds: ['c100'] },
        ]);
        await scopes.freezer.freeze(ctx, scopeUuid);
        expect((await adapter.filter(ctx, owner, partner))?.include).toEqual([
            { productIds: ['p1'] },
        ]);
    });

    it('is unknown when a value has no ERP id', async () => {
        const { owner } = await save('rebate-agreement', 'goods', 'product', [
            crit('product.category', 'in', ['101']),
        ]);
        expect(await adapter.filter(ctx, owner, partner)).toBeNull();
    });
});

describe('turnover filter of a rebate program', () => {
    it('counts a participant inside the program scope only', async () => {
        const inside = await save('rebate-program', 'main', 'partner', [
            crit('partner.member', 'in', ['1']),
        ]);
        const outside = await save('rebate-program', 'main', 'partner', [
            crit('partner.member', 'in', ['2']),
        ]);
        expect(await adapter.filter(ctx, inside.owner, partner)).not.toBeNull();
        expect(await adapter.filter(ctx, outside.owner, partner)).toBeNull();
    });
});
