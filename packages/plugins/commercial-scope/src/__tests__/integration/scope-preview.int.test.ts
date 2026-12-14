import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PREVIEW_CAP } from '../../types';
import { crit, ctxWith, openScopeDb, seedBase, tree, type ScopeDb } from './scope-fixture';

// Real Postgres: the criterion tree runs through the shared list filter engine on the real tables.
let scopes: ScopeDb;
const ctx = ctxWith();
const labels = (sample: Array<{ label: string }>): string[] => sample.map(s => s.label);

beforeAll(async () => {
    scopes = await openScopeDb('scope_preview');
});
afterAll(async () => scopes.close());
beforeEach(async () => {
    Object.assign(scopes.seen, { counterparties: null, partners: null });
    await seedBase(scopes.db);
});

describe('previewScope', () => {
    it('a counterparty group is the group and its subgroups, every member counted once', async () => {
        const result = await scopes.preview.preview(
            ctx,
            'counterparty',
            tree(
                [
                    crit('counterparty.group', 'in', ['G1']),
                    crit('counterparty.territory', 'in', ['10', '11']),
                ],
                'OR',
            ),
        );
        expect(labels(result.sample)).toEqual(['Alpha', 'Beta', 'Epsilon']);
        expect(result.total).toBe(3);
        expect(result.totalCapped).toBe(false);
    });

    it('the territory and channel slices follow the partner membership, an ended one does not count', async () => {
        for (const slice of [
            crit('counterparty.territory', 'in', ['10']),
            crit('counterparty.channel', 'in', ['1']),
        ]) {
            const result = await scopes.preview.preview(ctx, 'counterparty', tree([slice]));
            expect(labels(result.sample)).toEqual(['Alpha', 'Beta']);
        }
        await scopes.db.query(
            `UPDATE partner_counterparty SET "validFrom" = '1999-01-01', "validTo" = '2000-01-01' WHERE "counterpartyId" = 2`,
        );
        const later = await scopes.preview.preview(
            ctx,
            'counterparty',
            tree([crit('counterparty.territory', 'in', ['10'])]),
        );
        expect(labels(later.sample)).toEqual(['Alpha']);
    });

    it('an exclusion wins over an inclusion, and the sample says why each member is in', async () => {
        const result = await scopes.preview.preview(
            ctx,
            'counterparty',
            tree([
                crit('counterparty.group', 'in', ['G1']),
                crit('counterparty.branch', 'in', ['b1'], true),
            ]),
        );
        expect(labels(result.sample)).toEqual(['Epsilon']);
        const [member] = result.sample;
        expect(member.result).toBe('matched');
        expect(member.criteria.map(c => [c.sliceKey, c.result, c.reason])).toEqual([
            ['counterparty.group', 'matched', 'SCOPE_REASON_MATCHED'],
            ['counterparty.branch', 'not_matched', 'SCOPE_REASON_NOT_MATCHED'],
        ]);
    });

    it('all is explicit; with an exclusion it is everything but the excluded', async () => {
        const result = await scopes.preview.preview(
            ctx,
            'counterparty',
            tree([crit('all', 'all', null), crit('counterparty.active', 'eq', false, true)]),
        );
        expect(result.total).toBe(4);
        expect(labels(result.sample)).not.toContain('Epsilon');
    });

    it('refuses an empty scope without touching the data', async () => {
        await expect(scopes.preview.preview(ctx, 'counterparty', tree([]))).rejects.toMatchObject({
            code: 'SCOPE_EMPTY',
        });
    });

    it('counts are bounded: over the cap the total says so and stays at the cap', async () => {
        await scopes.db.query(
            `INSERT INTO counterparty ("shortName") SELECT 'bulk' || g FROM generate_series(1, ${PREVIEW_CAP + 50}) g`,
        );
        const result = await scopes.preview.preview(
            ctx,
            'counterparty',
            tree([crit('all', 'all', null)]),
        );
        expect(result.total).toBe(PREVIEW_CAP);
        expect(result.totalCapped).toBe(true);
        expect(result.sample.length).toBeLessThanOrEqual(20);
    });

    it('a slice behind a permission is refused to a caller without it', async () => {
        const draft = tree([crit('counterparty.creditLimit', 'gte', 500)]);
        await expect(
            scopes.preview.preview(ctxWith([]), 'counterparty', draft),
        ).rejects.toMatchObject({
            code: 'SCOPE_SLICE_FORBIDDEN',
        });
        const allowed = await scopes.preview.preview(ctx, 'counterparty', draft);
        expect(labels(allowed.sample)).toEqual(['Alpha']);
    });

    it('compares the credit limit with the column as stored: whole currency units, no scaling', async () => {
        const at = async (op: string, value: number): Promise<string[]> =>
            labels(
                (
                    await scopes.preview.preview(
                        ctx,
                        'counterparty',
                        tree([crit('counterparty.creditLimit', op, value)]),
                    )
                ).sample,
            );
        expect(await at('gte', 1000)).toEqual(['Alpha']);
        expect(await at('gt', 1000)).toEqual([]);
        expect(await at('lt', 100)).toEqual(['Beta', 'Gamma', 'Delta', 'Epsilon']);
    });

    it('a stale aggregate is unknown: it never applies in the preview and says so in the check', async () => {
        const draft = tree([crit('counterparty.commitmentUnreachable', 'eq', true)]);
        const fresh = await scopes.preview.preview(ctx, 'counterparty', draft);
        expect(labels(fresh.sample)).toEqual(['Alpha']);
        expect(fresh.staleSlices).toEqual([]);

        await scopes.db.query(
            `UPDATE contract_commitment_fact SET "updatedAt" = now() - interval '5 days'`,
        );
        const stale = await scopes.preview.preview(ctx, 'counterparty', draft);
        expect(stale.total).toBe(0);
        expect(stale.staleSlices).toEqual(['counterparty.commitmentUnreachable']);
        expect(stale.dataDate.getTime()).toBeLessThan(Date.now() - 4 * 24 * 3_600_000);

        const check = await scopes.preview.check(ctx, 'counterparty', draft, 1);
        expect(check.result).toBe('unknown');
        expect(check.evaluation.criteria[0]).toMatchObject({
            result: 'unknown',
            reason: 'SCOPE_REASON_STALE_DATA',
        });
    });

    it('products: brand, category and name through the same engine, deleted products never match', async () => {
        const byBrand = await scopes.preview.preview(
            ctx,
            'product',
            tree([crit('product.brand', 'in', [5])]),
        );
        expect(labels(byBrand.sample)).toEqual(['Bolt M6']);
        const byCategory = await scopes.preview.preview(
            ctx,
            'product',
            tree([crit('product.category', 'in', ['100', '101'])]),
        );
        expect(byCategory.total).toBe(2);
        const byName = await scopes.preview.preview(
            ctx,
            'product',
            tree([crit('product.name', 'contains', 'BOLT')]),
        );
        expect(labels(byName.sample)).toEqual(['Bolt M6']);
    });

    it('partners by the group of their counterparties, subtree included, each partner once', async () => {
        const result = await scopes.preview.preview(
            ctx,
            'partner',
            tree([crit('partner.group', 'in', ['G1'])]),
        );
        expect(labels(result.sample)).toEqual(['P1']);
        expect(result.total).toBe(1);
    });

    it('orders by sum', async () => {
        const result = await scopes.preview.preview(
            ctx,
            'order',
            tree([crit('order.total', 'gt', 1000)]),
        );
        expect(labels(result.sample)).toEqual(['o1']);
    });
});

describe('the member list and stored value names', () => {
    it('pages the members with skip, the total stays', async () => {
        const all = tree([crit('all', 'all', null)]);
        const rest = await scopes.preview.preview(ctx, 'counterparty', all, 3);
        expect(labels(rest.sample)).toEqual(['Delta', 'Epsilon']);
        expect(rest.total).toBe(5);
    });

    it('names stored values, an unknown slice or id answers nothing', async () => {
        const { options } = scopes;
        const named = await options.labels(ctx, 'counterparty.member', ['2']);
        expect(named).toEqual([{ id: '2', label: 'Beta' }]);
        const product = await options.labels(ctx, 'product.member', ['1']);
        expect(product).toEqual([{ id: '1', label: 'Bolt M6' }]);
        expect(await options.labels(ctx, 'order.total', ['1'])).toEqual([]);
        expect(await options.labels(ctx, 'partner.member', ["1' OR true --"])).toEqual([]);
    });
});

describe('a caller who sees only some counterparties', () => {
    const all = tree([crit('all', 'all', null)]);

    it('counts, lists and checks only the visible ones', async () => {
        scopes.seen.counterparties = [1, 3];
        const result = await scopes.preview.preview(ctx, 'counterparty', all);
        expect(result.sample.map(s => s.subjectId)).toEqual([1, 3]);
        expect(result).toMatchObject({ total: 2, limited: true });
        await expect(scopes.preview.check(ctx, 'counterparty', all, 2)).rejects.toMatchObject({
            code: 'SCOPE_SUBJECT_NOT_FOUND',
        });
    });

    it('sees nothing when the rule gives nobody, never everything', async () => {
        Object.assign(scopes.seen, { counterparties: [], partners: [] });
        expect((await scopes.preview.preview(ctx, 'counterparty', all)).total).toBe(0);
        expect((await scopes.preview.preview(ctx, 'partner', all)).total).toBe(0);
    });

    it('names only visible records and their groups with the parent groups', async () => {
        scopes.seen.counterparties = [2];
        const { options } = scopes;
        expect(await options.labels(ctx, 'counterparty.member', ['1', '2'])).toEqual([
            { id: '2', label: 'Beta' },
        ]);
        await scopes.db.query(`UPDATE counterparty_group_erp SET name = "erpId"`);
        const groups = await options.labels(ctx, 'counterparty.group', ['G1', 'G2', 'G3']);
        expect(groups.map(g => g.id).sort()).toEqual(['G1', 'G2']);
    });
});

describe('checkScope', () => {
    it('answers per criterion for one subject, with the overall result', async () => {
        const draft = tree([
            crit('counterparty.group', 'in', ['G1']),
            crit('counterparty.branch', 'in', ['b2']),
            crit('counterparty.priceType', 'in', ['wholesale'], true),
        ]);
        const miss = await scopes.preview.check(ctx, 'counterparty', draft, 1);
        expect(miss.result).toBe('not_matched');
        expect(miss.evaluation.criteria.map(c => c.result)).toEqual([
            'matched',
            'not_matched',
            'matched',
        ]);
        expect(miss.evaluation.criteria[2].reason).toBe('SCOPE_REASON_EXCLUDED');

        const hit = await scopes.preview.check(
            ctx,
            'counterparty',
            tree([crit('counterparty.branch', 'in', ['b2'])]),
            3,
        );
        expect(hit.result).toBe('matched');
    });

    it('a subject that does not exist is refused', async () => {
        await expect(
            scopes.preview.check(ctx, 'counterparty', tree([crit('all', 'all', null)]), 999),
        ).rejects.toMatchObject({ code: 'SCOPE_SUBJECT_NOT_FOUND' });
    });
});
