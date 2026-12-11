import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { gqlOk } from '../harness/graphql';

const MOVE = `mutation($c: ID!, $t: ID!, $r: String!) { movePartnerCounterparty(counterpartyId: $c, toPartnerId: $t, reason: $r) { id } }`;
const ONE = `query($id: ID!) { partner(id: $id) { id counterpartyCount } }`;
const LINKED = `query($id: ID!) { partnerCounterparties(partnerId: $id) { totalItems items { erpId } } }`;
const SITES = `query($p: ID!) { partnerSites(partnerId: $p) { totalItems items { siteId } } }`;

const ROLES = `query($id: ID!) { administrator(id: $id) { user { roles { id } } } }`;
const SET_ROLES = `mutation($i: UpdateAdministratorInput!) { updateAdministrator(input: $i) { id } }`;
const SPLIT = `mutation($p: ID!, $c: [ID!]!, $n: String!, $r: String!) { splitPartner(partnerId: $p, counterpartyIds: $c, newName: $n, reason: $r) { id counterpartyCount } }`;
const MERGE = `mutation($s: ID!, $t: ID!, $r: String!) { mergePartners(sourcePartnerId: $s, targetPartnerId: $t, reason: $r) { id } }`;
const PARTNERS = `{ partners(options: { take: 100 }) { items { id } } }`;

const suffix = Math.random().toString(36).slice(2, 10);
const original = new Map<string, string[]>();
let probeRoleId: string;
let root: string;
let partnerId: string;
let homeA: string;
let homeB: string;
let splitId: string | undefined;

// A partner follows its responsible person, a counterparty follows its branch: one partner may span both branches.
// The branch heads get the whole partner scope on top of their own role; their counterparty scope stays the branch.
async function widenPartnerScope(key: 'head-a' | 'head-b'): Promise<string> {
    const id = seed().admins[key];
    const roles = await admin<{ administrator: { user: { roles: { id: string }[] } } }>(
        root,
        ROLES,
        { id },
    );
    const ids = roles.data!.administrator.user.roles.map(r => r.id);
    original.set(id, ids);
    const set = await admin(root, SET_ROLES, { i: { id, roleIds: [...ids, probeRoleId] } });
    expect(set.errors).toEqual([]);
    return staffToken(key);
}

// Puts a-own (branch A) and b-own (branch B) into one partner, wherever earlier specs left them.
beforeAll(async () => {
    root = await staffToken('superadmin');
    const director = await staffToken('director');
    const code = `probe-partner-branch-${suffix}`;
    const role = await gqlOk<{ createRole: { id: string } }>(
        inject('accessBaseUrl'),
        'admin-api',
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        { i: { code, description: code, permissions: ['ReadPartners'] } },
        root,
    );
    probeRoleId = role.createRole.id;
    const configured = await admin(
        root,
        `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
        { r: code, c: JSON.stringify({ partner: 'all' }) },
    );
    expect(configured.errors).toEqual([]);
    const all = await admin<{ partners: { items: { id: string }[] } }>(director, PARTNERS);
    const holders = new Map<string, string>();
    for (const item of all.data!.partners.items) {
        const linked = await admin<{ partnerCounterparties: { items: { erpId: string }[] } }>(
            director,
            LINKED,
            { id: item.id },
        );
        for (const c of linked.data!.partnerCounterparties.items) holders.set(c.erpId, item.id);
    }
    homeA = holders.get('access-cp-a-own')!;
    homeB = holders.get('access-cp-b-own')!;
    partnerId = homeA;
    if (homeB !== homeA) {
        const moved = await admin(director, MOVE, {
            c: seed().counterparties['b-own'],
            t: partnerId,
            r: 'access test: one partner across two branches',
        });
        expect(moved.errors).toEqual([]);
    }
    const split = await admin<{ splitPartner: { id: string } }>(director, SPLIT, {
        p: partnerId,
        c: [seed().counterparties['a-own'], seed().counterparties['b-own']],
        n: `Access partner across branches ${suffix}`,
        r: 'access test: a partner of exactly one counterparty per branch',
    });
    if (split.errors.length === 0) {
        splitId = split.data!.splitPartner.id;
        partnerId = splitId;
    }
}, 120_000);

// Later specs expect the two counterparties where the seed left them.
afterAll(async () => {
    const director = await staffToken('director');
    if (homeB !== homeA)
        await admin(director, MOVE, {
            c: seed().counterparties['b-own'],
            t: homeB,
            r: 'access test: restore',
        });
    if (splitId) await admin(director, MERGE, { s: splitId, t: homeA, r: 'access test: restore' });
    for (const [id, roleIds] of original) await admin(root, SET_ROLES, { i: { id, roleIds } });
    await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, {
        id: probeRoleId,
    });
});

describe('a partner whose counterparties sit in two branches', () => {
    const erpIds = async (token: string): Promise<string[]> => {
        const result = await admin<{
            partnerCounterparties: { totalItems: number; items: { erpId: string }[] };
        }>(token, LINKED, { id: partnerId });
        expect(result.errors).toEqual([]);
        const linked = result.data!.partnerCounterparties;
        expect(linked.totalItems).toBe(linked.items.length);
        return linked.items.map(i => i.erpId).sort();
    };
    const siteIds = async (token: string): Promise<string[]> => {
        const result = await admin<{ partnerSites: { items: { siteId: string }[] } }>(
            token,
            SITES,
            { p: partnerId },
        );
        expect(result.errors).toEqual([]);
        return result.data!.partnerSites.items.map(i => i.siteId);
    };
    const count = async (token: string): Promise<number | undefined> => {
        const one = await admin<{ partner: { counterpartyCount: number } | null }>(token, ONE, {
            id: partnerId,
        });
        expect(one.errors).toEqual([]);
        return one.data!.partner?.counterpartyCount;
    };

    it('a branch A head with the whole partner scope sees the partner but only the branch A counterparty and its sites', async () => {
        const token = await widenPartnerScope('head-a');
        expect(await count(token)).toBe(1);
        expect(await erpIds(token)).toEqual(['access-cp-a-own']);
        const sites = await siteIds(token);
        expect(sites).toContain(seed().points['a-own']);
        expect(sites).not.toContain(seed().points['b-own']);
    });

    it('a branch B head gets the mirror picture', async () => {
        const token = await widenPartnerScope('head-b');
        expect(await count(token)).toBe(1);
        expect(await erpIds(token)).toEqual(['access-cp-b-own']);
        const sites = await siteIds(token);
        expect(sites).toContain(seed().points['b-own']);
        expect(sites).not.toContain(seed().points['a-own']);
    });

    it('the whole company scope sees both counterparties and both sites', async () => {
        const token = await staffToken('director');
        expect(await count(token)).toBe(2);
        expect(await erpIds(token)).toEqual(['access-cp-a-own', 'access-cp-b-own']);
        const sites = await siteIds(token);
        expect(sites).toContain(seed().points['a-own']);
        expect(sites).toContain(seed().points['b-own']);
    });
});
