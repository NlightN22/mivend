import {
    BRANCHES,
    COUNTERPARTIES,
    CUSTOMER_PASSWORD,
    CUSTOMERS,
    DEFAULT_BRANCH_ERP_ID,
    DEPARTMENTS,
    counterpartyErpId,
    counterpartyName,
    customerEmail,
    SEED_PARTNER_MEMBERS,
} from './fixture-plan';
import { deliverToInbox } from './inbox-seed';
import { addToSeedPartner } from './partner-seed';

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

const contractErpId = (erpId: string): string => `${erpId}-contract`;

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
    await postBatch(target, 'branch', [
        { erpId: BRANCHES.a, name: 'Access branch A' },
        { erpId: BRANCHES.b, name: 'Access branch B' },
    ]);
    await postBatch(target, 'departmentBranch', [
        { departmentErpId: DEPARTMENTS.a, branchErpId: BRANCHES.a },
        { departmentErpId: DEPARTMENTS.b, branchErpId: BRANCHES.b },
        { departmentErpId: DEPARTMENTS.default, branchErpId: DEFAULT_BRANCH_ERP_ID },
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
    const counterparties = COUNTERPARTIES.map(c => counterpartyErpId(c.key));
    await postBatch(
        target,
        'counterparty',
        COUNTERPARTIES.map((c, index) => ({
            erpId: counterpartyErpId(c.key),
            inn: `00000000${index + 10}`,
            legalName: `${counterpartyName(c.key)} LLC`,
            shortName: counterpartyName(c.key),
            creditLimit: 100000,
            creditBalance: 0,
            paymentDelayDays: 0,
            priceType: 'RETAIL',
            isActive: true,
            departmentId: c.department,
            mainContractErpId: contractErpId(counterpartyErpId(c.key)),
        })),
    );
    await postBatch(
        target,
        'contract',
        counterparties.map(erpId => ({
            erpId: contractErpId(erpId),
            counterpartyErpId: erpId,
            name: `Main contract ${erpId}`,
            organizationId: 'access-org',
            priceTypeId: 'RETAIL',
            isActive: true,
        })),
    );
    await postBatch(
        target,
        'tradingPoint',
        counterparties.map(erpId => ({
            erpId: `${erpId}-point`,
            counterpartyErpId: erpId,
            name: `Point of ${erpId}`,
            address: 'Test street 1',
            latitude: 10,
            longitude: 10,
            isActive: true,
        })),
    );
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
    await postBatch(
        target,
        'customer',
        CUSTOMERS.map(c => ({
            email: customerEmail(c.key),
            firstName: 'Access',
            lastName: c.key,
            password: CUSTOMER_PASSWORD,
        })),
    );
    await addToSeedPartner(target, adminToken, SEED_PARTNER_MEMBERS.map(counterpartyErpId));
    await postBatch(
        target,
        'customerCounterparty',
        CUSTOMERS.map(c => ({
            customerEmail: customerEmail(c.key),
            counterpartyErpId: counterpartyErpId(c.counterparty),
        })),
    );
}
