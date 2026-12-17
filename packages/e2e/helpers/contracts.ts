import { adminGql } from './api';
import { adminTokenFor } from './api-tokens';
import { MANAGER_ACCOUNTS } from '../fixtures/accounts';

const CONTRACTS_COUNTERPARTY_INN = '5100000077';
export const TERMS_COUNTERPARTY_INN = '5100000078';

export async function directorToken(): Promise<string> {
    return adminTokenFor(
        MANAGER_ACCOUNTS.generalDirector.username,
        MANAGER_ACCOUNTS.generalDirector.password,
    );
}

export interface SeededContract {
    id: string;
    version: number;
    counterpartyId: string;
}

export async function findSeededContract(
    erpId: string,
    inn: string = CONTRACTS_COUNTERPARTY_INN,
): Promise<SeededContract> {
    const token = await directorToken();
    const found = await adminGql<{ counterparties: { items: { id: string }[] } }>(
        `query($inn: String!) { counterparties(options: { filter: { inn: { eq: $inn } } }) { items { id } } }`,
        { inn },
        token,
    );
    const counterpartyId = found.data.counterparties.items[0]?.id;
    if (!counterpartyId) throw new Error(`Counterparty with INN ${inn} is not seeded`);
    const contracts = await adminGql<{
        contracts: { id: string; erpId: string | null; version: number }[];
    }>(
        `query($c: ID!) { contracts(counterpartyId: $c) { id erpId version } }`,
        { c: counterpartyId },
        token,
    );
    const contract = contracts.data.contracts.find(c => c.erpId === erpId);
    if (!contract) throw new Error(`Contract ${erpId} is not seeded`);
    return { id: contract.id, version: contract.version, counterpartyId };
}

// A term change appends an amendment, the record the amendment files hang on.
export async function amendContractTerms(contract: SeededContract, days: number): Promise<void> {
    await adminGql(
        `mutation($i: UpdateContractInput!) { updateContract(input: $i) { id } }`,
        {
            i: {
                id: contract.id,
                expectedVersion: contract.version,
                paymentDelayDays: days,
                reason: 'E2E amendment for the files check',
            },
        },
        await directorToken(),
    );
}

// Files a failed test left on the contract's amendments, found by name prefix.
export async function removeAmendmentFiles(contractId: string, prefix: string): Promise<void> {
    const token = await directorToken();
    const listed = await adminGql<{
        contractAmendments: { files: { uuid: string; fileName: string }[] }[];
    }>(
        `query($c: ID!) { contractAmendments(contractId: $c) { files { uuid fileName } } }`,
        { c: contractId },
        token,
    );
    const stale = listed.data.contractAmendments
        .flatMap(a => a.files)
        .filter(f => f.fileName.startsWith(prefix));
    for (const file of stale) {
        await adminGql(
            `mutation($u: String!) { deleteContractFile(uuid: $u) }`,
            { u: file.uuid },
            token,
        );
    }
}
