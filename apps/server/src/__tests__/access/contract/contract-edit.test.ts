import { beforeAll, describe, expect, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id uuid number version awaitingErp status erpId } }`;
const UPDATE = `mutation($i: UpdateContractInput!) { updateContract(input: $i) { id version name } }`;
const LIST = `query($c: ID!) { contracts(counterpartyId: $c) { id name awaitingErp } }`;
const SEEDED = `query($c: ID!) { contracts(counterpartyId: $c) { organizationId priceTypeId currency } }`;
const CARD = `query($id: ID!) { contract(id: $id) { id name } }`;

interface Created {
    id: string;
    uuid: string;
    number: string;
    version: number;
    awaitingErp: boolean;
    erpId: string | null;
}

interface Refs {
    organizationId: string;
    priceTypeId: string;
    currency: string;
}
let refs: Refs;

const input = (counterpartyId: string, name: string): Record<string, unknown> => ({
    counterpartyId,
    name,
    ...refs,
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    paymentKind: 'bank',
    contractType: 'type-access',
    contractKind: 'kind-access',
    settlementMode: 'by-orders',
});

const WRITERS: ActorKey[] = ['operator-a', 'manager-a', 'head-a', 'director'];
const OUT_OF_REACH: ActorKey[] = ['manager-b', 'head-b'];

describe('contract create and edit', () => {
    let counterparty: string;

    beforeAll(async () => {
        counterparty = seed().counterparties['a-own'];
        const seeded = await admin<{ contracts: Refs[] }>(await staffToken('director'), SEEDED, {
            c: counterparty,
        });
        refs = seeded.data!.contracts.find(c => c.currency)!;
    });

    it.each(WRITERS)('lets %s create and edit a contract of a visible client', async key => {
        const token = await staffToken(key);
        const created = await admin<{ createContract: Created }>(token, CREATE, {
            i: input(counterparty, `access-contract-${key}`),
        });
        expect(created.errors).toEqual([]);
        const contract = created.data!.createContract;
        expect(contract).toMatchObject({ version: 1, awaitingErp: true, erpId: null });
        expect(contract.number).toMatch(/^\d+$/);
        const updated = await admin<{ updateContract: { version: number } }>(token, UPDATE, {
            i: { id: contract.id, name: `access-contract-${key}-edited` },
        });
        expect(updated.errors).toEqual([]);
        expect(updated.data!.updateContract.version).toBe(2);
        const list = await admin<{ contracts: { id: string }[] }>(token, LIST, { c: counterparty });
        expect(list.data!.contracts.map(c => c.id)).toContain(contract.id);
    });

    it.each(OUT_OF_REACH)(
        'refuses %s a client out of reach, in the list, card and create',
        async key => {
            const token = await staffToken(key);
            const created = await admin(token, CREATE, {
                i: input(counterparty, 'access-contract-hidden'),
            });
            expect(created.errors?.[0]?.message).toMatch(/not found/i);
            const list = await admin(token, LIST, { c: counterparty });
            expect(list.errors?.[0]?.message).toMatch(/not found/i);
            const owner = await admin<{ createContract: Created }>(
                await staffToken('director'),
                CREATE,
                { i: input(counterparty, `access-contract-for-${key}`) },
            );
            const id = owner.data!.createContract.id;
            expect(
                (await admin<{ contract: unknown }>(token, CARD, { id })).data?.contract,
            ).toBeNull();
            const edit = await admin(token, UPDATE, { i: { id, name: 'stolen' } });
            expect(edit.errors?.[0]?.message).toMatch(/not found/i);
        },
    );
});
