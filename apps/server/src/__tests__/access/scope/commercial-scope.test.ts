import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';

const SLICES = `query { scopeSlices { key subject operators } }`;
const PREVIEW = `query($s: String!, $t: ScopeGroupInput!) { previewScope(subjectType: $s, tree: $t) { total totalCapped dataDate sample { subjectId } } }`;
const CHECK = `query($s: String!, $t: ScopeGroupInput!, $id: ID!) { checkScope(subjectType: $s, tree: $t, subjectId: $id) { result evaluation { criteria { sliceKey result reason } } } }`;
const LABELS = `query { scopeValueLabels(sliceKey: "partner.member", ids: ["1"]) { id } }`;
const REGIONS = `query { scopeRegionOptions(search: "a") { id } }`;
const SAVED = `query($u: String!) { applicabilityScope(uuid: $u) { uuid } }`;
const SAVED_CHECK = `query($u: String!, $id: ID!) { checkApplicabilityScope(uuid: $u, subjectId: $id) { mode result } }`;
const SAVE = `mutation($i: SaveApplicabilityScopeInput!) { saveApplicabilityScope(input: $i) { uuid version mode } }`;
const FREEZE = `mutation($u: String!) { freezeApplicabilityScope(uuid: $u) { mode version } }`;
const UNFREEZE = `mutation($u: String!) { unfreezeApplicabilityScope(uuid: $u) { mode version } }`;

const ALL_TREE = { operator: 'AND', criteria: [{ sliceKey: 'all', operator: 'all' }] };

// One valid criterion per catalog slice; a new slice must add its row or this file fails.
const SAMPLE: Record<string, { operator: string; value: unknown }> = {
    'counterparty.group': { operator: 'in', value: ['x'] },
    'counterparty.branch': { operator: 'in', value: ['x'] },
    'counterparty.priceType': { operator: 'in', value: ['x'] },
    'counterparty.manager': { operator: 'in', value: ['x'] },
    'counterparty.region': { operator: 'in', value: ['x'] },
    'counterparty.member': { operator: 'in', value: [1] },
    'counterparty.partner': { operator: 'in', value: ['1'] },
    'counterparty.active': { operator: 'eq', value: true },
    'counterparty.creditLimit': { operator: 'gt', value: 0 },
    'counterparty.territory': { operator: 'in', value: ['1'] },
    'counterparty.channel': { operator: 'in', value: ['1'] },
    'counterparty.commitmentUnreachable': { operator: 'eq', value: true },
    'partner.member': { operator: 'in', value: [1] },
    'partner.status': { operator: 'in', value: ['x'] },
    'partner.group': { operator: 'in', value: ['x'] },
    'product.member': { operator: 'in', value: [1] },
    'product.brand': { operator: 'in', value: [1] },
    'product.category': { operator: 'in', value: ['1'] },
    'product.name': { operator: 'contains', value: 'x' },
    'order.total': { operator: 'gt', value: 0 },
};

const DENIED_ACTORS: ActorKey[] = ['manager-a', 'manager-b', 'head-a', 'head-b', 'operator-a'];

describe('commercial scope', () => {
    it.each(DENIED_ACTORS)('%s cannot read, build, check or change a scope', async key => {
        const token = await staffToken(key);
        const owner = randomUUID();
        const attempts: Array<[string, Record<string, unknown>]> = [
            [SLICES, {}],
            [PREVIEW, { s: 'counterparty', t: ALL_TREE }],
            [CHECK, { s: 'counterparty', t: ALL_TREE, id: seed().counterparties['a-own'] }],
            [LABELS, {}],
            [REGIONS, {}],
            [SAVED, { u: owner }],
            [SAVED_CHECK, { u: owner, id: '1' }],
            [
                SAVE,
                {
                    i: {
                        ownerType: 'rebate-program',
                        ownerUuid: owner,
                        subjectType: 'counterparty',
                        tree: ALL_TREE,
                    },
                },
            ],
            [FREEZE, { u: owner }],
            [UNFREEZE, { u: owner }],
        ];
        for (const [query, variables] of attempts) {
            const result = await admin(token, query, variables);
            expect(result.errors.join()).toMatch(DENIED);
        }
    });

    it('lets the director build, preview, check, freeze and unfreeze a scope', async () => {
        const token = await staffToken('director');
        const counterparty = seed().counterparties['a-own'];
        const owner = randomUUID();
        const tree = {
            operator: 'AND',
            criteria: [
                { sliceKey: 'all', operator: 'all' },
                {
                    sliceKey: 'counterparty.member',
                    operator: 'in',
                    value: [Number(counterparty)],
                    exclude: true,
                },
            ],
        };
        const input = {
            ownerType: 'rebate-program',
            ownerUuid: owner,
            subjectType: 'counterparty',
            tree,
        };
        const saved = await admin<{ saveApplicabilityScope: { uuid: string; version: number } }>(
            token,
            SAVE,
            { i: input },
        );
        expect(saved.errors).toEqual([]);
        const { uuid } = saved.data!.saveApplicabilityScope;

        const preview = await admin<{
            previewScope: { total: number; sample: Array<{ subjectId: string }> };
        }>(token, PREVIEW, {
            s: 'counterparty',
            t: tree,
        });
        expect(preview.errors).toEqual([]);
        expect(preview.data!.previewScope.total).toBeGreaterThan(0);
        expect(preview.data!.previewScope.sample.map(s => s.subjectId)).not.toContain(counterparty);

        const check = await admin<{ checkScope: { result: string } }>(token, CHECK, {
            s: 'counterparty',
            t: tree,
            id: counterparty,
        });
        expect(check.errors).toEqual([]);
        expect(check.data!.checkScope.result).toBe('not_matched');

        const frozen = await admin<{ freezeApplicabilityScope: { mode: string } }>(token, FREEZE, {
            u: uuid,
        });
        expect(frozen.errors).toEqual([]);
        expect(frozen.data!.freezeApplicabilityScope.mode).toBe('frozen');
        const answer = await admin<{ checkApplicabilityScope: { mode: string; result: string } }>(
            token,
            SAVED_CHECK,
            {
                u: uuid,
                id: seed().counterparties['b-own'],
            },
        );
        expect(answer.errors).toEqual([]);
        expect(answer.data!.checkApplicabilityScope.mode).toBe('frozen');

        const back = await admin<{ unfreezeApplicabilityScope: { mode: string } }>(
            token,
            UNFREEZE,
            { u: uuid },
        );
        expect(back.errors).toEqual([]);
        expect(back.data!.unfreezeApplicabilityScope.mode).toBe('dynamic');
    });

    it('every slice of the catalog runs against the real schema', async () => {
        const token = await staffToken('director');
        const slices = await admin<{ scopeSlices: Array<{ key: string; subject: string }> }>(
            token,
            SLICES,
        );
        expect(slices.errors).toEqual([]);
        const catalog = slices.data!.scopeSlices;
        expect(catalog.map(s => s.key).sort()).toEqual(Object.keys(SAMPLE).sort());
        for (const slice of catalog) {
            const tree = {
                operator: 'AND',
                criteria: [{ sliceKey: slice.key, ...SAMPLE[slice.key] }],
            };
            const result = await admin(token, PREVIEW, { s: slice.subject, t: tree });
            expect({ key: slice.key, errors: result.errors }).toEqual({
                key: slice.key,
                errors: [],
            });
        }
    });

    it('refuses an empty scope and a slice of another subject', async () => {
        const token = await staffToken('director');
        const empty = await admin(token, PREVIEW, {
            s: 'counterparty',
            t: { operator: 'AND', criteria: [] },
        });
        expect(empty.errors.join()).toMatch(/at least one criterion/);
        const foreign = await admin(token, PREVIEW, {
            s: 'counterparty',
            t: {
                operator: 'AND',
                criteria: [{ sliceKey: 'product.brand', operator: 'in', value: [1] }],
            },
        });
        expect(foreign.errors.join()).toMatch(/Unknown slice/);
    });
});
