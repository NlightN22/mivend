import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { saleContractName } from '../seed/fixture-plan';
import { uploadContractFile as upload } from './contract-file-upload';

const CONTRACTS = `query($c: ID!) { counterpartyContracts(counterpartyId: $c) { items { id name } } }`;
const CONFIRM = `mutation($u: String!, $o: String!, $d: String!) { confirmContractFile(uuid: $u, origin: $o, signedOn: $d) { uuid } }`;
const SHEET = `mutation($u: String!) { issueContractFileSheet(fileUuid: $u) { uuid sourceFileUuid } }`;
const LIST = `query($c: ID!) { contractDocuments(contractId: $c) { uuid templateKind sourceFileUuid } }`;
const DELETE = `mutation($u: String!) { deleteContractFile(uuid: $u) }`;

// The kind ships default bodies, so an allowed caller issues without any uploaded template.
describe('contract file registration sheet', () => {
    let director: string;
    let managerA: string;
    let managerB: string;
    let operator: string;
    let contractId: string;
    let uuid: string;

    beforeAll(async () => {
        director = await staffToken('director');
        managerA = await staffToken('manager-a');
        managerB = await staffToken('manager-b');
        operator = await staffToken('operator-a');
        const result = await admin<{
            counterpartyContracts: { items: Array<{ id: string; name: string }> };
        }>(director, CONTRACTS, { c: seed().counterparties['a-own'] });
        contractId = result.data!.counterpartyContracts.items.find(
            c => c.name === saleContractName('a-own'),
        )!.id;
        [uuid] = await upload(managerA, contractId, 'scan', null, '%PDF-1.4 sheet-access-test');
    });

    afterAll(async () => {
        await admin(director, DELETE, { u: uuid });
    });

    it('refuses a role without the right and a manager who does not see the contract', async () => {
        expect((await admin(operator, SHEET, { u: uuid })).errors?.[0]).toMatch(DENIED);
        const hidden = await admin(managerB, SHEET, { u: uuid });
        expect(hidden.errors?.[0]).toMatch(/not found|denied|permission/i);
    });

    it('is refused for an unconfirmed file by the file, not by access', async () => {
        const result = await admin(managerA, SHEET, { u: uuid });
        expect(result.errors?.[0]).toMatch(/not confirmed/i);
    });

    it('issues the sheet of a confirmed file once and lists it for the director', async () => {
        const done = await admin(managerA, CONFIRM, { u: uuid, o: 'client-form', d: '2026-01-15' });
        expect(done.errors ?? []).toEqual([]);
        const first = await admin<{ issueContractFileSheet: { uuid: string } }>(managerA, SHEET, {
            u: uuid,
        });
        expect(first.errors ?? []).toEqual([]);
        const again = await admin<{ issueContractFileSheet: { uuid: string } }>(managerA, SHEET, {
            u: uuid,
        });
        expect(again.data!.issueContractFileSheet.uuid).toBe(
            first.data!.issueContractFileSheet.uuid,
        );
        const listed = await admin<{ contractDocuments: Array<{ sourceFileUuid: string | null }> }>(
            director,
            LIST,
            { c: contractId },
        );
        expect(listed.data!.contractDocuments.filter(d => d.sourceFileUuid === uuid)).toHaveLength(
            1,
        );
    });

    it('shows no sheets of a contract to a manager who does not see it', async () => {
        const listed = await admin<{ contractDocuments: unknown[] }>(managerB, LIST, {
            c: contractId,
        });
        expect(listed.data?.contractDocuments ?? []).toEqual([]);
    });
});
