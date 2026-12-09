import { beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const MOVE = `mutation($c: ID!, $t: ID!, $r: String!) { movePartnerCounterparty(counterpartyId: $c, toPartnerId: $t, reason: $r) { id counterpartyCount } }`;
const SPLIT = `mutation($p: ID!, $c: [ID!]!, $n: String!, $r: String!) { splitPartner(partnerId: $p, counterpartyIds: $c, newName: $n, reason: $r) { id counterpartyCount } }`;
const MERGE = `mutation($s: ID!, $t: ID!, $r: String!) { mergePartners(sourcePartnerId: $s, targetPartnerId: $t, reason: $r) { id counterpartyCount } }`;
const RESOLVE = `mutation($p: ID!, $r: String!) { resolvePartnerReview(partnerId: $p, reason: $r) { id } }`;
const LOG = `query($p: ID!) { partnerStructureLog(partnerId: $p) { totalItems items { operation reason } } }`;
const ONE = `query($id: ID!) { partner(id: $id) { id } }`;

const ids = {} as Record<'one' | 'two', string>;

// Structure operations need ManagePartnerStructure (general director); EditPartners alone is not enough.
beforeAll(async () => {
    const director = await staffToken('director');
    const make = async (counterparty: 'a-own' | 'b-team', name: string): Promise<string> => {
        const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
            i: { counterpartyId: seed().counterparties[counterparty], name },
        });
        expect(result.errors).toEqual([]);
        return result.data!.createPartner.id;
    };
    ids.one = await make('a-own', 'Structure access one');
    ids.two = await make('b-team', 'Structure access two');
    const link = await admin(director, LINK, { p: ids.one, c: seed().counterparties['b-own'] });
    expect(link.errors).toEqual([]);
});

describe('structure operations need their own right', () => {
    it.each(['head-a', 'manager-a'] as const)(
        '%s is refused every operation and the log',
        async who => {
            const token = await staffToken(who);
            const c = seed().counterparties['b-own'];
            for (const [query, variables] of [
                [MOVE, { c, t: ids.two, r: 'x' }],
                [SPLIT, { p: ids.one, c: [c], n: 'N', r: 'x' }],
                [MERGE, { s: ids.one, t: ids.two, r: 'x' }],
                [RESOLVE, { p: ids.one, r: 'x' }],
                [LOG, { p: ids.one }],
            ] as const) {
                const result = await admin(token, query, variables);
                expect(result.errors.join()).toMatch(DENIED);
            }
        },
    );
});

describe('structure operations of the general director', () => {
    it('moves with a reason, refuses emptying the source and writes the log', async () => {
        const director = await staffToken('director');
        const c = seed().counterparties['b-own'];
        expect((await admin(director, MOVE, { c, t: ids.two, r: ' ' })).errors).not.toEqual([]);
        const moved = await admin<{ movePartnerCounterparty: { counterpartyCount: number } }>(
            director,
            MOVE,
            { c, t: ids.two, r: 'shared center' },
        );
        expect(moved.errors).toEqual([]);
        expect(moved.data!.movePartnerCounterparty.counterpartyCount).toBe(2);
        const last = await admin(director, MOVE, {
            c: seed().counterparties['a-own'],
            t: ids.two,
            r: 'x',
        });
        expect(last.errors.join()).toMatch(/at least one counterparty/);
        const log = await admin<{ partnerStructureLog: { totalItems: number } }>(director, LOG, {
            p: ids.one,
        });
        expect(log.data!.partnerStructureLog.totalItems).toBe(1);
    });

    it('splits, resolves a review is refused when none is open, and merges so the retired id resolves', async () => {
        const director = await staffToken('director');
        const split = await admin<{ splitPartner: { id: string } }>(director, SPLIT, {
            p: ids.two,
            c: [seed().counterparties['b-own']],
            n: 'Structure access split',
            r: 'independent center',
        });
        expect(split.errors).toEqual([]);
        const resolve = await admin(director, RESOLVE, { p: ids.one, r: 'checked' });
        expect(resolve.errors).not.toEqual([]);
        const merged = await admin<{ mergePartners: { id: string } }>(director, MERGE, {
            s: split.data!.splitPartner.id,
            t: ids.one,
            r: 'same center',
        });
        expect(merged.errors).toEqual([]);
        const resolved = await admin<{ partner: { id: string } }>(director, ONE, {
            id: split.data!.splitPartner.id,
        });
        expect(resolved.data!.partner.id).toBe(ids.one);
    });
});
