import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { saleContractName } from '../seed/fixture-plan';
import { uploadContractFile as upload } from './contract-file-upload';

const CONTRACTS = `query($c: ID!) { counterpartyContracts(counterpartyId: $c) { items { id name hasVerifiedSignedCopy files { uuid sha256 origin signedOn confirmedAt } } } }`;
const CONFIRM = `mutation($u: String!, $o: String!, $d: String!) { confirmContractFile(uuid: $u, origin: $o, signedOn: $d) { uuid origin signedOn confirmedAt } }`;
const CORRECT = `mutation($u: String!, $o: String!, $d: String!) { correctContractFileConfirmation(uuid: $u, origin: $o, signedOn: $d) { uuid origin signedOn } }`;
const DELETE = `mutation($u: String!) { deleteContractFile(uuid: $u) }`;

interface Contract {
    id: string;
    hasVerifiedSignedCopy: boolean;
    files: { uuid: string; sha256: string | null; confirmedAt: string | null }[];
}

describe('contract file confirmation', () => {
    let director: string;
    let managerA: string;
    let managerB: string;
    let operator: string;
    let contract: Contract;
    let uuid: string;
    const counterparty = (): string => seed().counterparties['a-own'];

    const contractOf = async (token: string): Promise<Contract> => {
        const result = await admin<{
            counterpartyContracts: { items: Array<Contract & { name: string }> };
        }>(token, CONTRACTS, { c: counterparty() });
        expect(result.errors ?? []).toEqual([]);
        return result.data!.counterpartyContracts.items.find(
            c => c.name === saleContractName('a-own'),
        )!;
    };
    const confirm = (token: string, day = '2026-01-15', origin = 'client-form') =>
        admin<{ confirmContractFile: { origin: string; signedOn: string; confirmedAt: string } }>(
            token,
            CONFIRM,
            {
                u: uuid,
                o: origin,
                d: day,
            },
        );

    beforeAll(async () => {
        director = await staffToken('director');
        managerA = await staffToken('manager-a');
        managerB = await staffToken('manager-b');
        operator = await staffToken('operator-a');
        contract = await contractOf(director);
        [uuid] = await upload(managerA, contract.id, 'scan', null, '%PDF-1.4 confirm-access-test');
    });

    afterAll(async () => {
        await admin(director, DELETE, { u: uuid });
    });

    it('refuses a confirmation without the right and for a contract the viewer cannot see', async () => {
        expect((await confirm(operator)).errors?.[0]).toMatch(DENIED);
        expect((await confirm(managerB)).errors?.length ?? 0).toBeGreaterThan(0);
        expect((await contractOf(director)).hasVerifiedSignedCopy).toBe(false);
    });

    it('refuses an unknown origin and a day that is not valid or is in the future', async () => {
        expect((await confirm(managerA, '2026-01-15', 'scanned')).errors?.length).toBeGreaterThan(
            0,
        );
        expect((await confirm(managerA, '2999-01-01')).errors?.length).toBeGreaterThan(0);
        expect((await confirm(managerA, '15.01.2026')).errors?.length).toBeGreaterThan(0);
    });

    it('lets a manager of the client confirm once, then correct, and the contract becomes verified', async () => {
        const done = await confirm(managerA);
        expect(done.errors ?? []).toEqual([]);
        expect(done.data!.confirmContractFile).toMatchObject({
            origin: 'client-form',
            signedOn: '2026-01-15',
        });
        expect((await confirm(managerA)).errors?.[0]).toMatch(/already confirmed/i);

        const fixed = await admin<{
            correctContractFileConfirmation: { origin: string; signedOn: string };
        }>(managerA, CORRECT, { u: uuid, o: 'own-form', d: '2026-01-10' });
        expect(fixed.errors ?? []).toEqual([]);
        expect(fixed.data!.correctContractFileConfirmation).toMatchObject({
            origin: 'own-form',
            signedOn: '2026-01-10',
        });
        expect((await contractOf(managerA)).hasVerifiedSignedCopy).toBe(true);
    });

    it('refuses a correction from a role without the right', async () => {
        const result = await admin(operator, CORRECT, { u: uuid, o: 'own-form', d: '2026-01-11' });
        expect(result.errors?.[0]).toMatch(DENIED);
    });
});
