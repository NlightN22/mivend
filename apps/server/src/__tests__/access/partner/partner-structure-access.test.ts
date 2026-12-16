import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const MOVE = `mutation($c: ID!, $t: ID!, $r: String!) { movePartnerCounterparty(counterpartyId: $c, toPartnerId: $t, reason: $r) { id counterpartyCount } }`;
const SPLIT = `mutation($p: ID!, $c: [ID!]!, $n: String!, $r: String!) { splitPartner(partnerId: $p, counterpartyIds: $c, newName: $n, reason: $r) { id counterpartyCount } }`;
const MERGE = `mutation($s: ID!, $t: ID!, $r: String!) { mergePartners(sourcePartnerId: $s, targetPartnerId: $t, reason: $r) { id counterpartyCount } }`;
const RESOLVE = `mutation($p: ID!, $r: String!) { resolvePartnerReview(partnerId: $p, reason: $r) { id } }`;
const LOG = `query($p: ID!) { partnerStructureLog(partnerId: $p) { totalItems items { operation reason details { creditLimitFrom creditLimitTo ownerToAdministratorId } } } }`;
const ONE = `query($id: ID!) { partner(id: $id) { id } }`;

const ids = {} as Record<'one', string>;

// Structure operations need ManagePartnerStructure (general director); EditPartners alone is not enough.
// Uses only the seed counterparties no other partner access test takes: a-point and none.
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-point', 'none']);
    const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
        i: {
            counterpartyId: seed().counterparties['a-point'],
            name: 'Structure access one',
            responsibleAdministratorId: seed().admins['manager-a'],
        },
    });
    expect(result.errors).toEqual([]);
    ids.one = result.data!.createPartner.id;
    const link = await admin(director, LINK, { p: ids.one, c: seed().counterparties.none });
    expect(link.errors).toEqual([]);
});

afterAll(async () => {
    if (ids.one) await restoreToSeedPartner(await staffToken('director'), [ids.one]);
});

describe('structure operations need their own right', () => {
    it.each(['head-a', 'manager-a'] as const)(
        '%s is refused every operation and the log',
        async who => {
            const token = await staffToken(who);
            const c = seed().counterparties.none;
            for (const [query, variables] of [
                [MOVE, { c, t: ids.one, r: 'x' }],
                [SPLIT, { p: ids.one, c: [c], n: 'N', r: 'x' }],
                [MERGE, { s: ids.one, t: ids.one, r: 'x' }],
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
    it('refuses a blank reason, splits, refuses emptying the source and merges back', async () => {
        const director = await staffToken('director');
        const c = seed().counterparties.none;
        const blank = await admin(director, SPLIT, { p: ids.one, c: [c], n: 'N', r: ' ' });
        expect(blank.errors).not.toEqual([]);
        const split = await admin<{ splitPartner: { id: string } }>(director, SPLIT, {
            p: ids.one,
            c: [c],
            n: 'Structure access split',
            r: 'independent center',
        });
        expect(split.errors).toEqual([]);
        const second = split.data!.splitPartner.id;
        const last = await admin(director, MOVE, { c, t: ids.one, r: 'x' });
        expect(last.errors.join()).toMatch(/at least one counterparty/);
        const resolve = await admin(director, RESOLVE, { p: ids.one, r: 'checked' });
        expect(resolve.errors).not.toEqual([]);
        const merged = await admin(director, MERGE, { s: second, t: ids.one, r: 'same center' });
        expect(merged.errors).toEqual([]);
        const resolved = await admin<{ partner: { id: string } }>(director, ONE, { id: second });
        expect(resolved.data!.partner.id).toBe(ids.one);
        const log = await admin<{ partnerStructureLog: { totalItems: number } }>(director, LOG, {
            p: ids.one,
        });
        expect(log.data!.partnerStructureLog.totalItems).toBeGreaterThanOrEqual(2);
    });
});
