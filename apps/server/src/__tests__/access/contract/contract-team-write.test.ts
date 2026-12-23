import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { HierarchyPeople, type HierarchyPerson } from '../harness/hierarchy-people';
import { idOf, stateOf } from '../counterparty/counterparty-queries';
import { PRICE_TYPES } from '../seed/fixture-plan';

const REFUSED = new RegExp(`${DENIED.source}|(counterparty|contract) not found`, 'i');
const REASSIGN = `mutation($c: ID!, $a: ID!) { reassignCounterpartyManager(counterpartyId: $c, administratorId: $a) { id } }`;
const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id version } }`;
const UPDATE = `mutation($i: UpdateContractInput!) { updateContract(input: $i) { id version name } }`;
const CARD = `query($id: ID!) { contract(id: $id) { id name version } }`;

const newInput = (counterpartyId: string): Record<string, unknown> => ({
    counterpartyId,
    name: 'access-team-contract-denied',
    organizationId: 'access-org',
    priceTypeId: PRICE_TYPES.a,
    currency: 'RUB',
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    paymentKind: 'bank',
    contractType: 'type-access',
    contractKind: 'kind-access',
    settlementMode: 'by-orders',
});

// The team is read-only for a head: a contract of his cross-department subordinate's customer is readable, never writable (#522).
describe('a head and the contract of his cross-department subordinate customer', () => {
    const people = new HierarchyPeople();
    let head: string;
    let original: string | null;
    let contractId: string;

    beforeAll(async () => {
        const sub: HierarchyPerson = await people.person('team-sub-contract', 'head-a');
        head = await staffToken('head-a');
        original = (await stateOf('a-own')).assignedManagerId;
        const root = await staffToken('superadmin');
        const moved = await admin(root, REASSIGN, { c: idOf('a-own'), a: sub.id });
        expect(moved.errors).toEqual([]);
        const created = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            { i: { ...newInput(seed().counterparties['a-own']), name: 'access-team-contract' } },
        );
        expect(created.errors).toEqual([]);
        contractId = created.data!.createContract.id;
    });

    afterAll(async () => {
        const root = await staffToken('superadmin');
        if (original) await admin(root, REASSIGN, { c: idOf('a-own'), a: original });
        await people.cleanup();
    });

    it('reads the contract through the reporting team', async () => {
        const card = await admin<{ contract: { id: string } }>(head, CARD, { id: contractId });
        expect(card.errors).toEqual([]);
        expect(card.data!.contract.id).toBe(contractId);
    });

    it('is refused when he edits it and nothing is written', async () => {
        const result = await admin(head, UPDATE, {
            i: { id: contractId, name: 'access-team-contract-hijacked', reason: 'access test' },
        });
        expect(result.errors.join()).toMatch(REFUSED);
        const card = await admin<{ contract: { name: string; version: number } }>(
            await staffToken('director'),
            CARD,
            { id: contractId },
        );
        expect(card.data!.contract).toMatchObject({ name: 'access-team-contract', version: 1 });
    });

    it('is refused when he creates one for that customer', async () => {
        const result = await admin(head, CREATE, {
            i: newInput(seed().counterparties['a-own']),
        });
        expect(result.errors.join()).toMatch(REFUSED);
        expect(result.data).toBeNull();
    });
});
