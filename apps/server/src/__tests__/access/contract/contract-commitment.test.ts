import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const ADD = `mutation($i: CreateContractCommitmentInput!) { createContractCommitment(input: $i) { id number kind target mode isActive consumption { state } } }`;
const EDIT = `mutation($i: UpdateContractCommitmentInput!) { updateContractCommitment(input: $i) { id mode } }`;
const OFF = `mutation($id: ID!, $r: String) { deactivateContractCommitment(id: $id, reason: $r) { id isActive } }`;
const LIST = `query($c: ID!) { contractCommitments(contractId: $c) { id isActive consumption { state } } }`;
const BY_COUNTERPARTY = `query($c: ID!) { counterpartyCommitments(counterpartyId: $c) { incomplete totals { kind } items { id } } }`;
const AMENDMENTS = `query($id: ID!) { contractAmendments(contractId: $id) { type } }`;

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

const contractInput = (counterpartyId: string, name: string): Record<string, unknown> => ({
    counterpartyId,
    name,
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
});

const commitment = (contractId: string): Record<string, unknown> => ({
    contractId,
    kind: 'volume',
    scope: 'contract',
    target: '500',
    mode: 'enforced',
    reason: 'access test',
});

const WRITERS: ActorKey[] = ['operator-a', 'manager-a', 'head-a', 'director'];

describe('contract commitments', () => {
    let own: string;
    let other: string;
    let ownCounterparty: string;
    let otherCounterparty: string;
    const admins: string[] = [];
    const roles: string[] = [];

    async function makeContract(counterparty: string, name: string): Promise<string> {
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            { i: contractInput(counterparty, name) },
        );
        expect(made.errors).toEqual([]);
        return made.data!.createContract.id;
    }

    beforeAll(async () => {
        ownCounterparty = seed().counterparties['a-own'];
        otherCounterparty = seed().counterparties['b-own'];
        own = await makeContract(ownCounterparty, 'commitment-own');
        other = await makeContract(otherCounterparty, 'commitment-other');
    });

    it.each(WRITERS)(
        'lets %s add, change and deactivate a commitment of a visible client',
        async key => {
            const token = await staffToken(key);
            const added = await admin<{ createContractCommitment: { id: string; number: string } }>(
                token,
                ADD,
                { i: commitment(own) },
            );
            expect(added.errors).toEqual([]);
            const { id, number } = added.data!.createContractCommitment;
            expect(number).toMatch(/^\d+$/);
            const changed = await admin(token, EDIT, {
                i: { id, mode: 'target', reason: 'relaxed' },
            });
            expect(changed.errors).toEqual([]);
            const off = await admin(token, OFF, { id, r: 'dropped' });
            expect(off.errors).toEqual([]);
        },
    );

    it('records every change as a terms-change amendment of the contract', async () => {
        const history = await admin<{ contractAmendments: Array<{ type: string }> }>(
            await staffToken('head-a'),
            AMENDMENTS,
            { id: own },
        );
        const kinds = history.data!.contractAmendments.map(a => a.type);
        expect(kinds.length).toBeGreaterThanOrEqual(WRITERS.length * 3);
        expect(new Set(kinds)).toEqual(new Set(['terms-change']));
    });

    it.each(['manager-b', 'head-b'] as ActorKey[])(
        'refuses %s every write on a contract of a client out of reach',
        async key => {
            const token = await staffToken(key);
            const added = await admin(token, ADD, { i: commitment(own) });
            expect(added.errors[0]).toMatch(/not found/i);
            const mine = await admin<{ createContractCommitment: { id: string } }>(
                await staffToken('director'),
                ADD,
                { i: commitment(own) },
            );
            const id = mine.data!.createContractCommitment.id;
            expect(
                (await admin(token, EDIT, { i: { id, mode: 'target', reason: 'r' } })).errors[0],
            ).toMatch(/not found/i);
            expect((await admin(token, OFF, { id, r: 'r' })).errors[0]).toMatch(/not found/i);
        },
    );

    it('hides the commitments of a client out of reach: empty lists, not an error', async () => {
        await admin(await staffToken('director'), ADD, { i: commitment(other) });
        const token = await staffToken('manager-a');
        const list = await admin<{ contractCommitments: unknown[] }>(token, LIST, { c: other });
        expect(list.errors).toEqual([]);
        expect(list.data!.contractCommitments).toEqual([]);
        const total = await admin<{
            counterpartyCommitments: { totals: unknown[]; items: unknown[] };
        }>(token, BY_COUNTERPARTY, { c: otherCounterparty });
        expect(total.errors).toEqual([]);
        expect(total.data!.counterpartyCommitments).toMatchObject({ totals: [], items: [] });
    });

    it('shows a visible client its commitments; a contract the ERP has not answered for reads as awaiting', async () => {
        const list = await admin<{
            contractCommitments: Array<{ isActive: boolean; consumption: { state: string } }>;
        }>(await staffToken('head-a'), LIST, { c: own });
        expect(list.errors).toEqual([]);
        expect(list.data!.contractCommitments.length).toBeGreaterThan(0);
        const active = list.data!.contractCommitments.filter(c => c.isActive);
        expect(active.every(c => c.consumption.state === 'AWAITING_ERP')).toBe(true);
        const aggregate = await admin<{ counterpartyCommitments: { incomplete: boolean } }>(
            await staffToken('head-a'),
            BY_COUNTERPARTY,
            { c: ownCounterparty },
        );
        expect(aggregate.errors).toEqual([]);
        expect(aggregate.data!.counterpartyCommitments.incomplete).toBe(true);
    });

    it('refuses a role without ManageContracts to write, but lets it read what it sees', async () => {
        const base = inject('accessBaseUrl');
        const root = await staffToken('superadmin');
        const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base, 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            {
                i: {
                    code: 'commitment-reader',
                    description: 'r',
                    permissions: ['ReadCounterparty'],
                },
            },
        );
        roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            {
                r: 'commitment-reader',
                c: JSON.stringify({ counterparty: 'all', order: 'all', proformaInvoice: 'all' }),
            },
        );
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Commitment',
                    lastName: 'Reader',
                    emailAddress: 'commitment-reader@access.test',
                    password: 'access-test-password',
                    roleIds: [role.createRole.id],
                },
            },
        );
        admins.push(made.createAdministrator.id);
        const token = await login(
            base,
            'admin-api',
            'commitment-reader@access.test',
            'access-test-password',
        );
        expect((await admin(token, ADD, { i: commitment(own) })).errors[0]).toMatch(DENIED);
        expect((await admin(token, EDIT, { i: { id: '1', mode: 'target' } })).errors[0]).toMatch(
            DENIED,
        );
        expect((await admin(token, OFF, { id: '1' })).errors[0]).toMatch(DENIED);
        expect((await admin(token, LIST, { c: own })).errors).toEqual([]);
    });

    afterAll(async () => {
        const root = await staffToken('superadmin');
        const call = (query: string, variables: Record<string, unknown>): Promise<unknown> =>
            gqlOk(inject('accessBaseUrl'), 'admin-api', query, variables, root);
        for (const id of admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });
});
