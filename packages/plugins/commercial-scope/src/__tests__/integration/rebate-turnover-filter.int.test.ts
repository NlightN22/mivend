import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RebateFactPort, type RebateTurnoverFilter } from '@mivend/plugin-rebate';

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

// An agreement is never outside a scope, so its filter is a filter or unknown.
const applied = async (owner: {
    kind: 'agreement' | 'program';
    uuid: string;
}): Promise<RebateTurnoverFilter | null> =>
    (await adapter.filter(ctx, owner, partner)) as RebateTurnoverFilter | null;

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
        expect((await applied(owner))?.counterpartyIds).toEqual([2]);
    });

    it('names goods by their ERP ids, also once frozen', async () => {
        const { owner, scopeUuid } = await save('rebate-agreement', 'goods', 'product', [
            crit('product.brand', 'in', ['5']),
            crit('product.category', 'in', ['100']),
        ]);
        expect((await applied(owner))?.include).toEqual([
            { manufacturerIds: ['m5'], productCategoryIds: ['c100'] },
        ]);
        await scopes.freezer.freeze(ctx, scopeUuid);
        expect((await applied(owner))?.include).toEqual([{ productIds: ['p1'] }]);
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
        expect(await adapter.filter(ctx, inside.owner, partner)).toMatchObject({ include: [] });
        expect(await adapter.filter(ctx, outside.owner, partner)).toBe('outside');
    });

    it('is unknown, not outside, when it cannot be computed', async () => {
        const missing = { kind: 'program' as const, uuid: randomUUID() };
        expect(await adapter.filter(ctx, missing, partner)).toBeNull();
    });
});

describe('description of the scopes for an approver', () => {
    it('names the participant conditions instead of their ids', async () => {
        const { owner } = await save('rebate-program', 'main', 'partner', [
            crit('partner.member', 'in', ['1']),
        ]);
        expect((await adapter.describe(ctx, owner)).participants).toEqual({
            match: 'all',
            criteria: [
                { sliceKey: 'partner.member', operator: 'in', values: ['P1'], exclude: false },
            ],
            groups: [],
        });
    });

    it('counts the matching counterparties of the partner and keeps the goods apart', async () => {
        const { owner } = await save('rebate-agreement', 'counterparties', 'counterparty', [
            crit('counterparty.member', 'in', ['2', '3']),
        ]);
        expect(await adapter.describe(ctx, owner, partner)).toMatchObject({
            goods: null,
            counterparties: { count: 1 },
        });
    });
});
