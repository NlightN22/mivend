import { seedBranches } from './branch-seed';
import { contractErpId, seedClients } from './client-seed';
import { seedPortalCustomers } from './customer-seed';
import {
    COUNTERPARTIES,
    CUSTOMERS,
    DEPARTMENTS,
    counterpartyErpId,
    counterpartyName,
    placedBranch,
    customerEmail,
    SEED_PARTNER_MEMBERS,
} from './fixture-plan';
import { deliverToInbox } from './inbox-seed';

export interface ImportTarget {
    baseUrl: string;
    token: string;
    database: string;
}

export async function postBatch(
    target: ImportTarget,
    type: string,
    records: object[],
    exchange = type,
): Promise<void> {
    const response = await fetch(`${target.baseUrl}/erp/import/batch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${target.token}` },
        body: JSON.stringify({
            exchangeId: `access-seed-${exchange}`,
            records: records.map(data => ({ type, data })),
        }),
    });
    const body = (await response.json()) as { failed?: number };
    if (!response.ok || (body.failed ?? 0) > 0)
        throw new Error(`erp-import ${type} failed: ${JSON.stringify(body)}`);
}

const DEPARTMENT_NAMES = {
    a: 'Access department A',
    b: 'Access department B',
    default: 'Access default department',
};

export async function seedMasterData(
    target: ImportTarget,
    adminToken: string,
    database: string,
): Promise<void> {
    await deliverToInbox(database, [
        {
            stream: 'department',
            entityId: DEPARTMENTS.root,
            fields: { name: 'Access root department', isActive: true },
        },
        ...(['a', 'b', 'default'] as const).map(key => ({
            stream: 'department' as const,
            entityId: DEPARTMENTS[key],
            fields: { name: DEPARTMENT_NAMES[key], parentId: DEPARTMENTS.root, isActive: true },
        })),
    ]);
    await deliverToInbox(database, [
        {
            stream: 'organization',
            entityId: 'access-org',
            fields: {
                name: 'Access test seller',
                legalName: 'Access test seller',
                inn: '000000000010',
                isActive: true,
                mainBankAccountId: 'access-org-account',
            },
        },
        {
            stream: 'bank',
            entityId: 'access-bank',
            fields: { name: 'Access test bank', bik: '000000001', isActive: true },
        },
        {
            stream: 'bank-account',
            entityId: 'access-org-account',
            fields: {
                accountNumber: '00000000000000000001',
                bankId: 'access-bank',
                ownerId: 'access-org',
                ownerType: 'organization',
                isActive: true,
            },
        },
        {
            stream: 'contact-info',
            entityId: 'access-org',
            fields: { rows: [{ type: { name: 'Адрес' }, presentation: 'Test address 1' }] },
        },
    ]);
    const branches = await seedBranches(target, adminToken);
    // A client with a manager takes the manager's branch; the others are placed by a staff override.
    await seedClients(
        target,
        adminToken,
        COUNTERPARTIES.map((c, index) => ({
            erpId: counterpartyErpId(c.key),
            name: counterpartyName(c.key),
            inn: `00000000${index + 10}`,
            mainContractId: contractErpId(counterpartyErpId(c.key)),
            contract: { priceTypeId: 'RETAIL', isActive: true, creditLimit: null },
            branchId: placedBranch(c) ? branches[placedBranch(c)!].id : null,
        })),
    );
    const counterparties = COUNTERPARTIES.map(c => counterpartyErpId(c.key));
    await postBatch(
        target,
        'document',
        counterparties.map((erpId, index) => ({
            erpId: `${erpId}-document`,
            type: 'reconciliation',
            counterpartyErpId: erpId,
            number: `90${index + 1}`,
            issueDate: '2026-01-15T00:00:00.000Z',
            amount: 1000,
            currencyCode: 'RUB',
        })),
    );
    await seedPortalCustomers(
        target,
        adminToken,
        CUSTOMERS.map(c => ({
            email: customerEmail(c.key),
            lastName: c.key,
            counterpartyErpId: counterpartyErpId(c.counterparty),
        })),
        SEED_PARTNER_MEMBERS.map(counterpartyErpId),
    );
}
