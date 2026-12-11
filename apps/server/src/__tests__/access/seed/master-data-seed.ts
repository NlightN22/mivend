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

export interface SeedTarget {
    baseUrl: string;
    database: string;
}

const DEPARTMENT_NAMES = {
    a: 'Access department A',
    b: 'Access department B',
    default: 'Access default department',
};

export async function seedMasterData(
    target: SeedTarget,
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
