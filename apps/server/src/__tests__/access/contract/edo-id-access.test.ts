import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const SET_COUNTERPARTY = `mutation($c: ID!, $e: String) { setCounterpartyEdoId(counterpartyId: $c, edoId: $e) { id edoId } }`;
const SET_ORGANIZATION = `mutation($o: String!, $e: String) { setOrganizationEdoId(erpId: $o, edoId: $e) { erpId edoId } }`;
const SET_FACTS = `mutation($o: String!, $b: String, $e: String) { setOrganizationContractFacts(erpId: $o, signerBasis: $b, email: $e) { erpId signerBasis email } }`;

describe('EDO id writes and the default price type', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'edo-id-access-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let updateCustomerOnly: string;
    let contractsOnly: string;
    let counterparty: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function staffWith(label: string, permissions: string[]): Promise<string> {
        const code = `probe-edo-${label}-${suffix}`;
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ counterparty: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Edo',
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
        counterparty = seed().counterparties['a-own'];
        updateCustomerOnly = await staffWith('customer', ['ReadCounterparty', 'UpdateCustomer']);
        contractsOnly = await staffWith('contracts', ['ReadCounterparty', 'ManageContracts']);
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses an actor with no right at all on both writes', async () => {
        const nobody = await staffWith('nobody', ['ReadCatalog']);
        expect(
            (await admin(nobody, SET_COUNTERPARTY, { c: counterparty, e: 'x' })).errors[0],
        ).toMatch(DENIED);
        expect(
            (await admin(nobody, SET_ORGANIZATION, { o: 'access-org', e: 'x' })).errors[0],
        ).toMatch(DENIED);
    });

    it('refuses UpdateCustomer without ManageContracts for the counterparty write', async () => {
        const result = await admin(updateCustomerOnly, SET_COUNTERPARTY, {
            c: counterparty,
            e: 'x',
        });
        expect(result.errors[0]).toMatch(DENIED);
    });

    it('refuses ManageContracts without UpdateCustomer for the organization write', async () => {
        const result = await admin(contractsOnly, SET_ORGANIZATION, { o: 'access-org', e: 'x' });
        expect(result.errors[0]).toMatch(DENIED);
    });

    it('refuses a counterparty outside the write scope and leaves its value alone', async () => {
        const outsider = await staffToken('manager-b');
        const result = await admin(outsider, SET_COUNTERPARTY, { c: counterparty, e: 'outsider' });
        expect(result.errors.length).toBeGreaterThan(0);
        const set = await admin<{ setCounterpartyEdoId: { edoId: string | null } }>(
            await staffToken('director'),
            SET_COUNTERPARTY,
            { c: counterparty, e: null },
        );
        expect(set.errors).toEqual([]);
        expect(set.data!.setCounterpartyEdoId.edoId).toBeNull();
    });

    it('writes and clears the id for the holders of the right', async () => {
        const set = await admin<{ setCounterpartyEdoId: { edoId: string } }>(
            contractsOnly,
            SET_COUNTERPARTY,
            { c: counterparty, e: '  edo-1  ' },
        );
        expect(set.errors).toEqual([]);
        expect(set.data!.setCounterpartyEdoId.edoId).toBe('edo-1');
        const org = await admin<{ setOrganizationEdoId: { edoId: string | null } }>(
            updateCustomerOnly,
            SET_ORGANIZATION,
            { o: 'access-org', e: 'edo-org' },
        );
        expect(org.errors).toEqual([]);
        expect(org.data!.setOrganizationEdoId.edoId).toBe('edo-org');
        const cleared = await admin<{ setOrganizationEdoId: { edoId: string | null } }>(
            updateCustomerOnly,
            SET_ORGANIZATION,
            { o: 'access-org', e: '' },
        );
        expect(cleared.data!.setOrganizationEdoId.edoId).toBeNull();
        await admin(contractsOnly, SET_COUNTERPARTY, { c: counterparty, e: null });
    });

    it('writes, trims and clears the authority basis and the e-mail only for UpdateCustomer', async () => {
        const denied = await admin(contractsOnly, SET_FACTS, { o: 'access-org', b: 'x', e: 'x' });
        expect(denied.errors[0]).toMatch(DENIED);
        const nobody = await staffWith('nobody-facts', ['ReadCatalog']);
        expect((await admin(nobody, SET_FACTS, { o: 'access-org', b: 'x' })).errors[0]).toMatch(
            DENIED,
        );
        const set = await admin<{
            setOrganizationContractFacts: { signerBasis: string; email: string };
        }>(updateCustomerOnly, SET_FACTS, {
            o: 'access-org',
            b: '  the charter ',
            e: ' org@example.test ',
        });
        expect(set.errors).toEqual([]);
        expect(set.data!.setOrganizationContractFacts).toMatchObject({
            signerBasis: 'the charter',
            email: 'org@example.test',
        });
        const cleared = await admin<{
            setOrganizationContractFacts: { signerBasis: string | null; email: string | null };
        }>(updateCustomerOnly, SET_FACTS, { o: 'access-org', b: '', e: null });
        expect(cleared.data!.setOrganizationContractFacts).toMatchObject({
            signerBasis: null,
            email: null,
        });
        const missing = await admin(updateCustomerOnly, SET_FACTS, { o: 'no-such-org', b: 'x' });
        expect(missing.errors.length).toBeGreaterThan(0);
    });

    const DEFAULT_TYPE = `query($c: ID!) { contractDefaultPriceType(counterpartyId: $c) }`;

    it('names the default price type to who may see it and gives null to who may not', async () => {
        const director = await admin<{ contractDefaultPriceType: string | null }>(
            await staffToken('director'),
            DEFAULT_TYPE,
            { c: counterparty },
        );
        expect(director.errors).toEqual([]);
        expect(director.data!.contractDefaultPriceType).toEqual(expect.any(String));
        const blind = await admin<{ contractDefaultPriceType: string | null }>(
            contractsOnly,
            DEFAULT_TYPE,
            { c: counterparty },
        );
        expect(blind.errors).toEqual([]);
        expect(blind.data!.contractDefaultPriceType).toBeNull();
        const nobody = await staffWith('nobody-default', ['ReadCatalog']);
        expect((await admin(nobody, DEFAULT_TYPE, { c: counterparty })).errors[0]).toMatch(DENIED);
    });
});
