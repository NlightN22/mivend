import { beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, customerToken, seed, staffToken } from '../harness/actors';
import { PRICE_TYPES } from '../seed/fixture-plan';
import { uploadContractFile } from './contract-file-upload';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const RENEW = `mutation($id: ID!) { renewContract(id: $id, termMonths: 1) { id } }`;
const AMENDMENTS = `query($id: ID!) { contractAmendments(contractId: $id) { id files { uuid kind amendmentId sizeBytes downloadUrl } } }`;
const CONTRACTS = `query($c: ID!) { counterpartyContracts(counterpartyId: $c) { items { id hasScan files { uuid } } } }`;

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

interface Amendment {
    id: string;
    files: {
        uuid: string;
        kind: string;
        amendmentId: string;
        sizeBytes: number;
        downloadUrl: string;
    }[];
}

describe('contract amendment files', () => {
    let director: string;
    let managerA: string;
    let operator: string;
    let managerB: string;
    let contractId: string;
    let amendmentId: string;
    let fileUuid: string;

    const amendmentsOf = async (token: string): Promise<Amendment[]> => {
        const result = await admin<{ contractAmendments: Amendment[] }>(token, AMENDMENTS, {
            id: contractId,
        });
        expect(result.errors).toEqual([]);
        return result.data!.contractAmendments;
    };

    beforeAll(async () => {
        director = await staffToken('director');
        managerA = await staffToken('manager-a');
        operator = await staffToken('operator-a');
        managerB = await staffToken('manager-b');
        const made = await admin<{ createContract: { id: string } }>(director, CREATE, {
            i: {
                counterpartyId: seed().counterparties['a-own'],
                name: 'amendment-files',
                organizationId: 'access-org',
                priceTypeId: PRICE_TYPES.a,
                currency: 'RUB',
                contractDate: day(-100),
                validFrom: day(-100),
                validTo: day(10),
                paymentKind: 'bank',
                contractType: 'type-access',
                contractKind: 'kind-access',
                settlementMode: 'by-orders',
            },
        });
        contractId = made.data!.createContract.id;
        const renewed = await admin(director, RENEW, { id: contractId });
        expect(renewed.errors).toEqual([]);
        amendmentId = (await amendmentsOf(director))[0].id;
    });

    it('lets a manager of the client attach a file and see it on the amendment', async () => {
        const [uuid] = await uploadContractFile(managerA, contractId, 'amendment', amendmentId);
        expect(uuid).toMatch(/^[0-9a-f-]{36}$/);
        fileUuid = uuid;
        const [amendment] = await amendmentsOf(managerA);
        expect(amendment.files.map(f => [f.uuid, f.kind, f.amendmentId])).toEqual([
            [uuid, 'amendment', amendmentId],
        ]);
        expect(amendment.files[0].sizeBytes).toBeGreaterThan(0);
    });

    it('refuses an upload without ManageContractFiles but lets that role read', async () => {
        const [message] = await uploadContractFile(operator, contractId, 'amendment', amendmentId);
        expect(message).toMatch(DENIED);
        const [amendment] = await amendmentsOf(operator);
        expect(amendment.files.map(f => f.uuid)).toEqual([fileUuid]);
    });

    it('refuses a manager of another branch and shows them nothing', async () => {
        const [message] = await uploadContractFile(managerB, contractId, 'amendment', amendmentId);
        expect(message).toMatch(/not found/i);
        const result = await admin<{ contractAmendments: Amendment[] }>(managerB, AMENDMENTS, {
            id: contractId,
        });
        expect(result.data?.contractAmendments).toEqual([]);
    });

    it('refuses an amendment that is not on the contract and a mismatched kind', async () => {
        const other = seed().counterparties['a-own'];
        const list = await admin<{ counterpartyContracts: { items: { id: string }[] } }>(
            director,
            CONTRACTS,
            { c: other },
        );
        const sibling = list.data!.counterpartyContracts.items.find(i => i.id !== contractId)!;
        const [wrong] = await uploadContractFile(director, sibling.id, 'amendment', amendmentId);
        expect(wrong).toMatch(/Amendment not found/);
        const [kind] = await uploadContractFile(director, contractId, 'scan', amendmentId);
        expect(kind).toMatch(/amendment kind/);
    });

    it('keeps the file out of the contract file list and the scan flag', async () => {
        const list = await admin<{
            counterpartyContracts: {
                items: { id: string; hasScan: boolean; files: { uuid: string }[] }[];
            };
        }>(director, CONTRACTS, { c: seed().counterparties['a-own'] });
        const mine = list.data!.counterpartyContracts.items.find(i => i.id === contractId)!;
        expect(mine.hasScan).toBe(false);
        expect(mine.files).toEqual([]);
    });

    it('downloads for visible staff, 404 for a hidden manager, the customer and a guest', async () => {
        const url = `${inject('accessBaseUrl')}/contract-file/${fileUuid}`;
        const get = (token?: string): Promise<Response> =>
            fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
        expect((await get(managerA)).status).toBe(200);
        expect((await get(operator)).status).toBe(200);
        expect((await get(managerB)).status).toBe(404);
        expect((await get(await customerToken('customer-a'))).status).toBe(404);
        expect((await get()).status).toBe(404);
    });
});
