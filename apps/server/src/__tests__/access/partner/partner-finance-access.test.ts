import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const FINANCE = `query($id: ID!) { partnerFinance(partnerId: $id) { partnerId limitCurrency hasCredit counterpartiesVisible counterpartiesWithoutData counterparties { counterpartyId hasData } } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;
const CREATE_PARTNER = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;

interface Finance {
    partnerFinance: { partnerId: string; counterparties: { counterpartyId: string }[] } | null;
}

describe('partner finance', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-finance-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let seedPartnerId: string;
    let outPartnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-finance-${label}-${suffix}`;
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
                    firstName: 'Finance',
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
        seedPartnerId = found.data!.partners.items[0].id;
        const director = await staffToken('director');
        await freeFromSeedPartner(director, ['b-own']);
        const made = await admin<{ createPartner: { id: string } }>(director, CREATE_PARTNER, {
            i: {
                counterpartyId: seed().counterparties['b-own'],
                name: `Finance access out ${suffix}`,
                responsibleAdministratorId: seed().admins['manager-b'],
            },
        });
        expect(made.errors).toEqual([]);
        outPartnerId = made.data!.createPartner.id;
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
        if (outPartnerId) await restoreToSeedPartner(root, [outPartnerId]);
    });

    it('refuses a ReadPartners holder without ReadCounterpartyCredit', async () => {
        const token = await actor('partners-only', ['ReadPartners']);
        const result = await admin(token, FINANCE, { id: seedPartnerId });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('refuses a ReadCounterpartyCredit holder without ReadPartners', async () => {
        const token = await actor('credit-only', ['ReadCounterpartyCredit']);
        const result = await admin(token, FINANCE, { id: seedPartnerId });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('answers a holder of both rights with the visible counterparties of the partner', async () => {
        const token = await actor('both', ['ReadPartners', 'ReadCounterpartyCredit']);
        const result = await admin<Finance>(token, FINANCE, { id: seedPartnerId });
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerFinance?.partnerId).toBe(seedPartnerId);
        expect(result.data!.partnerFinance!.counterparties.length).toBeGreaterThan(0);
    });

    it('answers null for a partner outside the manager scope and never lists its counterparties', async () => {
        const outside = await admin<Finance>(await staffToken('head-a'), FINANCE, {
            id: outPartnerId,
        });
        expect(outside.errors).toEqual([]);
        expect(outside.data!.partnerFinance).toBeNull();
        const owner = await admin<Finance>(await staffToken('director'), FINANCE, {
            id: outPartnerId,
        });
        expect(owner.data!.partnerFinance!.counterparties.map(c => c.counterpartyId)).toEqual([
            seed().counterparties['b-own'],
        ]);
    });
});
