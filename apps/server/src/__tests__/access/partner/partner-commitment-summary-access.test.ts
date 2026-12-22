import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { PRICE_TYPES, type CounterpartyKey } from '../seed/fixture-plan';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';
import { freeFromSeedPartner, restoreToSeedPartner, seedPartnerId } from './free-seed-counterparty';

const SUMMARY = `query($ids: [ID!]!) { partnerCommitmentSummaries(partnerIds: $ids) { partnerId worstState counts { unknown } partiallyVisible } }`;
const SEEDED_SUMMARY = `query($ids: [ID!]!) { partnerCommitmentSummaries(partnerIds: $ids) { partnerId worstState counts { unknown onTrack } counterpartiesWithCommitments counterpartiesVisible partiallyVisible } }`;
const SET_OWNER = `mutation($p: ID!, $a: ID!) { setPartnerOwner(partnerId: $p, administratorId: $a) { ownerAdministratorId } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;

describe('partner commitment summaries', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-commitment-summary-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-commitments-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ partner: 'all', counterparty: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Commitments',
                    lastName: label,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(account.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const found = await admin<{ partners: { items: { id: string }[] } }>(root, FIND, {
            n: SEED_PARTNER_NAME,
        });
        partnerId = found.data!.partners.items[0].id;
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses a ReadPartners holder without ReadCounterparty', async () => {
        const token = await actor('partners-only', ['ReadPartners']);
        const result = await admin(token, SUMMARY, { ids: [partnerId] });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('refuses a ReadCounterparty holder without ReadPartners', async () => {
        const token = await actor('counterparty-only', ['ReadCounterparty']);
        const result = await admin(token, SUMMARY, { ids: [partnerId] });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('answers a holder of both rights without errors', async () => {
        const token = await actor('both', ['ReadPartners', 'ReadCounterparty']);
        const result = await admin<{ partnerCommitmentSummaries: Array<{ partnerId: string }> }>(
            token,
            SUMMARY,
            { ids: [partnerId] },
        );
        expect(result.errors).toEqual([]);
        expect(Array.isArray(result.data!.partnerCommitmentSummaries)).toBe(true);
    });

    it('refuses an invalid id and more than 50 ids', async () => {
        const token = await actor('bounds', ['ReadPartners', 'ReadCounterparty']);
        const bad = await admin(token, SUMMARY, { ids: ['abc'] });
        expect(bad.errors[0]).toMatch(/invalid id/i);
        const ids = Array.from({ length: 51 }, (_, i) => String(i + 1));
        const many = await admin(token, SUMMARY, { ids });
        expect(many.errors[0]).toMatch(/too large/i);
    });
});

const CREATE_PARTNER = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const UNLINK = `mutation($p: ID!, $c: ID!) { unlinkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const CREATE_CONTRACT = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const ADD_COMMITMENT = `mutation($i: CreateContractCommitmentInput!) { createContractCommitment(input: $i) { id } }`;
const DEACTIVATE = `mutation($id: ID!) { deactivateContractCommitment(id: $id, reason: "access test cleanup") { id } }`;

interface SummaryRow {
    partnerId: string;
    worstState: string;
    counts: { unknown: number; onTrack: number };
    counterpartiesWithCommitments: number;
    counterpartiesVisible: number;
    partiallyVisible: boolean;
}

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

// No daily worker runs here, so no fact exists and every live commitment reads UNKNOWN.
// The partial partner keeps a-free (no seed partner) and returns b-team to the seed partner.
describe('partner commitment summaries with live commitments', () => {
    const suffix = Math.random().toString(36).slice(2, 8);
    const partners = {} as Record<'full' | 'partial' | 'out' | 'empty', string>;
    const commitments: string[] = [];
    let director: string;

    async function partnerOf(
        key: keyof typeof partners,
        keys: CounterpartyKey[],
        withCommitment: CounterpartyKey[],
    ): Promise<void> {
        const created = await admin<{ createPartner: { id: string } }>(director, CREATE_PARTNER, {
            i: {
                counterpartyId: seed().counterparties[keys[0]],
                name: `Commitment access ${key} ${suffix}`,
                responsibleAdministratorId: seed().admins['manager-a'],
            },
        });
        expect(created.errors).toEqual([]);
        partners[key] = created.data!.createPartner.id;
        for (const extra of keys.slice(1)) {
            const link = await admin(director, LINK, {
                p: partners[key],
                c: seed().counterparties[extra],
            });
            expect(link.errors).toEqual([]);
        }
        for (const counterparty of withCommitment) {
            const contract = await admin<{ createContract: { id: string } }>(
                director,
                CREATE_CONTRACT,
                {
                    i: {
                        counterpartyId: seed().counterparties[counterparty],
                        name: `commitment-summary-${counterparty}-${suffix}`,
                        organizationId: 'access-org',
                        priceTypeId: PRICE_TYPES.a,
                        currency: 'RUB',
                        contractDate: day(-10),
                        validFrom: day(-10),
                        validTo: day(300),
                        paymentKind: 'bank',
                        contractType: 'type-access',
                        contractKind: 'kind-access',
                        settlementMode: 'by-orders',
                    },
                },
            );
            expect(contract.errors).toEqual([]);
            const added = await admin<{ createContractCommitment: { id: string } }>(
                director,
                ADD_COMMITMENT,
                {
                    i: {
                        contractId: contract.data!.createContract.id,
                        kind: 'volume',
                        scope: 'contract',
                        target: '500',
                        mode: 'target',
                        reason: 'access test',
                    },
                },
            );
            expect(added.errors).toEqual([]);
            commitments.push(added.data!.createContractCommitment.id);
        }
    }

    const read = async (token: string): Promise<Map<string, SummaryRow>> => {
        const result = await admin<{ partnerCommitmentSummaries: SummaryRow[] }>(
            token,
            SEEDED_SUMMARY,
            { ids: Object.values(partners) },
        );
        expect(result.errors).toEqual([]);
        return new Map(result.data!.partnerCommitmentSummaries.map(r => [r.partnerId, r]));
    };

    beforeAll(async () => {
        director = await staffToken('director');
        await freeFromSeedPartner(director, ['a-point', 'a-free', 'b-team', 'none', 'b-own']);
        await partnerOf('full', ['a-point'], ['a-point']);
        await partnerOf('partial', ['a-free', 'b-team'], ['a-free', 'b-team']);
        await partnerOf('out', ['b-own'], ['b-own']);
        await partnerOf('empty', ['none'], []);
    });

    afterAll(async () => {
        const root = await staffToken('superadmin');
        for (const id of commitments) await admin(root, DEACTIVATE, { id });
        await restoreToSeedPartner(
            root,
            [partners.full, partners.out, partners.empty].filter(Boolean),
        );
        if (partners.partial) {
            const home = await seedPartnerId(root);
            await admin(root, UNLINK, { p: partners.partial, c: seed().counterparties['b-team'] });
            await admin(root, LINK, { p: home, c: seed().counterparties['b-team'] });
            await admin(root, SET_OWNER, { p: partners.partial, a: seed().admins['head-a'] });
        }
    });

    it('rolls up a visible commitment as UNKNOWN, never ON_TRACK, and drops out-of-scope and commitment-free partners', async () => {
        const rows = await read(await staffToken('head-a'));
        expect([...rows.keys()].sort()).toEqual([partners.full, partners.partial].sort());
        const full = rows.get(partners.full)!;
        expect(full).toMatchObject({
            worstState: 'UNKNOWN',
            counterpartiesWithCommitments: 1,
            counterpartiesVisible: 1,
            partiallyVisible: false,
        });
        expect(full.counts).toMatchObject({ unknown: 1, onTrack: 0 });
    });

    it('marks a partner with a hidden counterparty partially visible and counts only the visible one', async () => {
        const row = (await read(await staffToken('head-a'))).get(partners.partial)!;
        expect(row).toMatchObject({
            worstState: 'UNKNOWN',
            counterpartiesWithCommitments: 1,
            counterpartiesVisible: 1,
            partiallyVisible: true,
        });
        expect(row.counts.unknown).toBe(1);
        expect(Object.keys(row).some(k => /hidden/i.test(k))).toBe(false);
    });

    it('shows a caller with the whole scope every partner that has a live commitment', async () => {
        const rows = await read(director);
        expect([...rows.keys()].sort()).toEqual(
            [partners.full, partners.partial, partners.out].sort(),
        );
        expect(rows.get(partners.partial)).toMatchObject({
            counterpartiesWithCommitments: 2,
            counterpartiesVisible: 2,
            partiallyVisible: false,
        });
        expect(rows.get(partners.partial)!.counts.unknown).toBe(2);
    });
});
