import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RebateScopePort } from '@mivend/plugin-rebate';

import { RebateScopeAdapter } from '../../rebate-scope.adapter';
import type { SaveScopeInput } from '../../scope-save.service';
import { crit, ctxWith, openScopeDb, seedBase, tree, type ScopeDb } from './scope-fixture';

// Real Postgres: the scope of a rebate program or agreement changes only while it is a draft.
let scopes: ScopeDb;
const ctx = ctxWith();
let program: string;

const input = (group: string, expectedVersion?: number): SaveScopeInput => ({
    ownerType: 'rebate-program',
    ownerUuid: program,
    subjectType: 'partner',
    tree: tree([crit('partner.member', 'in', [group])]),
    expectedVersion,
});
const status = (value: string): Promise<unknown> =>
    scopes.db.query(`UPDATE rebate_program SET status = $1`, [value]);

beforeAll(async () => {
    scopes = await openScopeDb('scope_owner_lock');
});
afterAll(async () => scopes.close());
beforeEach(async () => {
    await seedBase(scopes.db);
    await scopes.db.query(
        `TRUNCATE rebate_program, rebate_agreement, applicability_scope, scope_group, scope_criterion, scope_frozen_member, scope_history RESTART IDENTITY`,
    );
    program = randomUUID();
    await scopes.db.query(`INSERT INTO rebate_program (uuid, status) VALUES ($1, 'draft')`, [
        program,
    ]);
});

describe('scope of a rebate program', () => {
    it.each(['approval', 'active', 'suspended', 'ended'])(
        'refuses every change while the program is %s, a repeat of the same rules aside',
        async value => {
            const saved = await scopes.saver.save(ctx, input('1'));
            await status(value);
            const locked = { code: 'SCOPE_OWNER_LOCKED' };
            await expect(scopes.saver.save(ctx, input('2', 1))).rejects.toMatchObject(locked);
            await expect(scopes.freezer.freeze(ctx, saved.uuid)).rejects.toMatchObject(locked);
            await expect(
                scopes.saver.save(ctx, { ...input('2'), purpose: 'other' }),
            ).rejects.toMatchObject(locked);
            expect((await scopes.saver.save(ctx, input('1', 1))).version).toBe(1);
        },
    );

    it('keeps a frozen audience frozen and lets a draft change', async () => {
        const saved = await scopes.saver.save(ctx, input('1'));
        expect((await scopes.saver.save(ctx, input('2', 1))).version).toBe(2);
        await scopes.freezer.freeze(ctx, saved.uuid);
        await status('active');
        await expect(scopes.freezer.unfreeze(ctx, saved.uuid)).rejects.toMatchObject({
            code: 'SCOPE_OWNER_LOCKED',
        });
    });

    it('counts the partners the rules select, also once frozen', async () => {
        const saved = await scopes.saver.save(ctx, input('1'));
        const adapter = new RebateScopeAdapter(
            scopes.saved,
            new RebateScopePort(),
            scopes.preview,
            scopes.connection,
        );
        expect(await adapter.countPartners(ctx, saved.uuid)).toBe(1);
        await scopes.freezer.freeze(ctx, saved.uuid);
        expect(await adapter.countPartners(ctx, saved.uuid)).toBe(1);
        expect(await adapter.countPartners(ctx, randomUUID())).toBeNull();
    });
});

describe('scope of a rebate agreement', () => {
    it.each(['approval', 'active', 'ended'])(
        'keeps the goods and counterparties of an agreement that is %s',
        async value => {
            const agreement = randomUUID();
            await scopes.db.query(
                `INSERT INTO rebate_agreement (uuid, status) VALUES ($1, 'draft')`,
                [agreement],
            );
            const own = (group: string, expectedVersion?: number): SaveScopeInput => ({
                ...input(group, expectedVersion),
                ownerType: 'rebate-agreement',
                ownerUuid: agreement,
                purpose: 'counterparties',
            });
            await scopes.saver.save(ctx, own('1'));
            await scopes.db.query(`UPDATE rebate_agreement SET status = $1`, [value]);
            await expect(scopes.saver.save(ctx, own('2', 1))).rejects.toMatchObject({
                code: 'SCOPE_OWNER_LOCKED',
            });
            expect((await scopes.saver.save(ctx, own('1', 1))).version).toBe(1);
        },
    );
});
