import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { QueryCounter } from 'shared';

import type { SaveScopeInput } from '../../scope-save.service';
import { MAX_FROZEN_MEMBERS } from '../../types';
import { crit, ctxWith, openScopeDb, seedBase, tree, type ScopeDb } from './scope-fixture';

// Real Postgres: saving, freezing and the history of a scope under the owner lock.
const counter: QueryCounter = { count: 0 };
let scopes: ScopeDb;
const ctx = ctxWith();

const input = (over: Partial<SaveScopeInput> = {}): SaveScopeInput => ({
    ownerType: 'test-rule',
    ownerUuid: randomUUID(),
    subjectType: 'counterparty',
    tree: tree([crit('counterparty.group', 'in', ['G1'])]),
    ...over,
});
const count = async (sql: string, params: unknown[] = []): Promise<number> =>
    Number((await scopes.db.query(sql, params))[0].n);

beforeAll(async () => {
    scopes = await openScopeDb('scope_store', counter);
});
afterAll(async () => scopes.close());
beforeEach(async () => {
    await seedBase(scopes.db);
    await scopes.db.query(
        `TRUNCATE applicability_scope, scope_group, scope_criterion, scope_frozen_member, scope_history RESTART IDENTITY`,
    );
});

describe('slice catalog', () => {
    it('is seeded from the code once, with one version row per definition, and syncing again changes nothing', async () => {
        const before = await count('SELECT count(*) AS n FROM scope_slice_version');
        await scopes.catalog.sync(ctx);
        expect(await count('SELECT count(*) AS n FROM scope_slice_version')).toBe(before);
        const listed = await scopes.catalog.list(ctx, 'product');
        expect(listed.map(s => s.key)).toEqual([
            'product.brand',
            'product.category',
            'product.member',
            'product.name',
        ]);
        expect(listed.every(s => s.definitionVersion === 1)).toBe(true);
    });

    it('moves the version and keeps the old meaning when a definition changes', async () => {
        await scopes.db.query(
            `UPDATE scope_slice SET "definitionHash" = 'old' WHERE key = 'order.total'`,
        );
        await scopes.catalog.sync(ctx);
        const [row] = await scopes.db.query(
            `SELECT "definitionVersion" FROM scope_slice WHERE key = 'order.total'`,
        );
        expect(row.definitionVersion).toBe(2);
        expect(
            await count(
                `SELECT count(*) AS n FROM scope_slice_version WHERE "sliceKey" = 'order.total'`,
            ),
        ).toBe(2);
    });
});

describe('save', () => {
    it('stores the tree, round trips it and writes one history row', async () => {
        const scope = await scopes.saver.save(
            ctx,
            input({
                tree: tree([
                    crit('counterparty.creditLimit', 'between', { start: 1, end: 9 }),
                    crit('counterparty.branch', 'in', ['b1'], true),
                ]),
            }),
        );
        expect(scope.version).toBe(1);
        expect(scope.tree.criteria[0]).toMatchObject({
            operator: 'between',
            value: { start: 1, end: 9 },
            exclude: false,
        });
        expect(await count('SELECT count(*) AS n FROM scope_history')).toBe(1);
    });

    it('refuses an empty scope and writes nothing', async () => {
        await expect(scopes.saver.save(ctx, input({ tree: tree([]) }))).rejects.toMatchObject({
            code: 'SCOPE_EMPTY',
        });
        expect(await count('SELECT count(*) AS n FROM applicability_scope')).toBe(0);
    });

    it('saving the same tree at the same version is a no-op; a changed tree bumps the version once', async () => {
        const first = input();
        const created = await scopes.saver.save(ctx, first);
        const again = await scopes.saver.save(ctx, first);
        expect(again.version).toBe(1);
        const same = await scopes.saver.save(ctx, { ...first, expectedVersion: 1 });
        expect(same.version).toBe(1);
        expect(await count('SELECT count(*) AS n FROM scope_history')).toBe(1);

        const edited = await scopes.saver.save(ctx, {
            ...first,
            tree: tree([crit('counterparty.group', 'in', ['G3'])]),
            expectedVersion: 1,
        });
        expect(edited.version).toBe(2);
        expect(edited.uuid).toBe(created.uuid);
        expect(await count('SELECT count(*) AS n FROM scope_history')).toBe(2);
        expect(await count('SELECT count(*) AS n FROM scope_criterion')).toBe(1);
    });

    it('refuses an edit made on an old version', async () => {
        const first = input();
        await scopes.saver.save(ctx, first);
        await scopes.saver.save(ctx, {
            ...first,
            tree: tree([crit('all', 'all', null)]),
            expectedVersion: 1,
        });
        await expect(
            scopes.saver.save(ctx, {
                ...first,
                tree: tree([crit('counterparty.group', 'in', ['G2'])]),
                expectedVersion: 1,
            }),
        ).rejects.toMatchObject({ code: 'SCOPE_VERSION_CONFLICT' });
    });

    it('concurrent creates of one owner leave one scope and one history row', async () => {
        const same = input();
        const results = await Promise.all(
            Array.from({ length: 5 }, () => scopes.saver.save(ctx, same)),
        );
        expect(new Set(results.map(r => r.uuid)).size).toBe(1);
        expect(await count('SELECT count(*) AS n FROM applicability_scope')).toBe(1);
        expect(await count('SELECT count(*) AS n FROM scope_history')).toBe(1);
    });

    it('writes in a fixed number of statements however large the tree is', async () => {
        const statements = async (criteria: number): Promise<number> => {
            const many = Array.from({ length: criteria }, (_, i) =>
                crit('counterparty.branch', 'in', [`b${i}`]),
            );
            const before = counter.count;
            await scopes.saver.save(ctx, input({ tree: tree(many, 'OR') }));
            return counter.count - before;
        };
        expect(await statements(25)).toBe(await statements(1));
    });
});

describe('freeze', () => {
    const members = (scopeId: number): Promise<number> =>
        count('SELECT count(*) AS n FROM scope_frozen_member WHERE "scopeId" = $1', [scopeId]);

    it('keeps the members of the moment; a dynamic scope follows the data', async () => {
        const scope = await scopes.saver.save(ctx, input());
        const frozen = await scopes.freezer.freeze(ctx, scope.uuid);
        expect(frozen).toMatchObject({ mode: 'frozen', version: 2, frozenFromVersion: 1 });
        expect(await members(frozen.id)).toBe(3);

        await scopes.db.query(
            `INSERT INTO counterparty ("shortName", "erpGroupLabel") VALUES ('Zeta', 'G2')`,
        );
        const answer = await scopes.saved.evaluate(ctx, scope.uuid, [6, 1]);
        const byId = Object.fromEntries(answer.subjects.map(s => [s.subjectId, s.result]));
        expect(byId).toEqual({ 1: 'matched', 6: 'not_matched' });
        expect(answer.mode).toBe('frozen');

        const dynamic = await scopes.freezer.unfreeze(ctx, scope.uuid);
        expect(dynamic).toMatchObject({ mode: 'dynamic', frozenAt: null, version: 3 });
        expect(await members(frozen.id)).toBe(0);
        const live = await scopes.saved.evaluate(ctx, scope.uuid, [6]);
        expect(live.subjects[0].result).toBe('matched');
        expect(live.definitionVersions).toEqual({ 'counterparty.group': 1 });
    });

    it('keeps the member ids with the frozen version, so the decision is reproducible after an unfreeze', async () => {
        const scope = await scopes.saver.save(ctx, input());
        await scopes.freezer.freeze(ctx, scope.uuid);
        await scopes.freezer.unfreeze(ctx, scope.uuid);
        const [row] = await scopes.db.query(
            `SELECT snapshot FROM scope_history WHERE "scopeId" = $1 AND event = 'frozen'`,
            [scope.id],
        );
        expect(row.snapshot.memberIds).toEqual([1, 2, 5]);
        expect(row.snapshot.members).toBe(3);
        expect(await members(scope.id)).toBe(0);
    });

    it('a slice removed from the code answers unknown and freezes nothing instead of failing', async () => {
        const scope = await scopes.saver.save(ctx, input());
        await scopes.db.query(
            `UPDATE scope_criterion SET "sliceKey" = 'counterparty.gone' WHERE "scopeId" = $1`,
            [scope.id],
        );
        const answer = await scopes.saved.evaluate(ctx, scope.uuid, [1]);
        expect(answer.subjects[0].result).toBe('unknown');
        expect(answer.subjects[0].criteria[0].reason).toBe('SCOPE_REASON_SLICE_REMOVED');
        const frozen = await scopes.freezer.freeze(ctx, scope.uuid);
        expect(await members(frozen.id)).toBe(0);
    });

    it('freezing twice is one freeze: one history row, no duplicate members', async () => {
        const scope = await scopes.saver.save(ctx, input());
        await Promise.all([
            scopes.freezer.freeze(ctx, scope.uuid),
            scopes.freezer.freeze(ctx, scope.uuid),
        ]);
        await scopes.freezer.freeze(ctx, scope.uuid);
        expect(await count(`SELECT count(*) AS n FROM scope_history WHERE event = 'frozen'`)).toBe(
            1,
        );
        expect(await members(scope.id)).toBe(3);
        expect(
            (
                await scopes.saver.save(ctx, {
                    ...input(),
                    ownerUuid: scope.ownerUuid,
                    ownerType: scope.ownerType,
                })
            ).version,
        ).toBe(2);
    });

    it('refuses to edit a frozen scope and to freeze one that is too large, writing nothing', async () => {
        const scope = await scopes.saver.save(ctx, input());
        await scopes.freezer.freeze(ctx, scope.uuid);
        await expect(
            scopes.saver.save(ctx, {
                ...input(),
                ownerUuid: scope.ownerUuid,
                tree: tree([crit('all', 'all', null)]),
                expectedVersion: 2,
            }),
        ).rejects.toMatchObject({ code: 'SCOPE_FROZEN' });

        const big = await scopes.saver.save(ctx, input({ tree: tree([crit('all', 'all', null)]) }));
        await scopes.db.query(
            `INSERT INTO counterparty ("shortName") SELECT 'bulk' || g FROM generate_series(1, ${MAX_FROZEN_MEMBERS}) g`,
        );
        await expect(scopes.freezer.freeze(ctx, big.uuid)).rejects.toMatchObject({
            code: 'SCOPE_TOO_LARGE_TO_FREEZE',
        });
        expect(await members(big.id)).toBe(0);
        expect(
            (
                await scopes.saver.save(ctx, {
                    ...input(),
                    ownerUuid: big.ownerUuid,
                    tree: tree([crit('all', 'all', null)]),
                })
            ).mode,
        ).toBe('dynamic');
    });
});

describe('reading a saved scope', () => {
    it('refuses a caller who may not use a slice of the tree, and lets a rule evaluate as the system', async () => {
        const scope = await scopes.saver.save(
            ctx,
            input({ tree: tree([crit('counterparty.creditLimit', 'gt', 1)]) }),
        );
        await expect(
            scopes.saved.evaluate(ctxWith([]), scope.uuid, [1], { enforceAccess: true }),
        ).rejects.toMatchObject({ code: 'SCOPE_SLICE_FORBIDDEN' });
        expect((await scopes.saved.evaluate(ctxWith([]), scope.uuid, [1])).subjects[0].result).toBe(
            'matched',
        );
        expect(
            (await scopes.saved.evaluate(ctx, scope.uuid, [1], { enforceAccess: true })).subjects,
        ).toHaveLength(1);
    });
});

describe('freeze racing an edit', () => {
    it('never freezes the members of one tree under another: they always match the final stored tree', async () => {
        for (let round = 0; round < 8; round++) {
            const base = input();
            const scope = await scopes.saver.save(ctx, base);
            const edit = scopes.saver
                .save(ctx, {
                    ...base,
                    tree: tree([crit('counterparty.group', 'in', ['G3'])]),
                    expectedVersion: 1,
                })
                .catch((error: { code?: string }) => error.code);
            const freeze = scopes.freezer.freeze(ctx, scope.uuid);
            const [editOutcome] = await Promise.all([edit, freeze]);

            const [stored] = await scopes.db.query(
                `SELECT mode, version FROM applicability_scope WHERE id = $1`,
                [scope.id],
            );
            expect(stored.mode).toBe('frozen');
            const finalTree = await scopes.saved.evaluate(ctx, scope.uuid, [1, 2, 3, 4, 5]);
            const frozenIds = (
                await scopes.db.query(
                    `SELECT "subjectId" FROM scope_frozen_member WHERE "scopeId" = $1 ORDER BY 1`,
                    [scope.id],
                )
            ).map((r: { subjectId: number }) => r.subjectId);
            const criteriaTree = finalTree.subjects
                .filter(s => s.criteria[0].result === 'matched')
                .map(s => s.subjectId);
            expect(frozenIds).toEqual(criteriaTree);
            expect(frozenIds).toEqual(typeof editOutcome === 'object' ? [3] : [1, 2, 5]);
            await scopes.db.query(
                `TRUNCATE applicability_scope, scope_group, scope_criterion, scope_frozen_member, scope_history RESTART IDENTITY`,
            );
        }
    });
});
