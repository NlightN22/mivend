import { DIRECTOR_ERP_ID, MANAGER_ACCOUNTS } from './accounts';

export const CONTRACTS_COUNTERPARTY = {
    erpId: 'e2e-cnt-contracts',
    shortName: 'Contracts Test Ltd',
};
export const TERMS_COUNTERPARTY = {
    erpId: 'e2e-cnt-terms',
    shortName: 'Special Terms Test Ltd',
};
export const TERMS_CONTRACT_ERP_ID = 'e2e-contract-terms';
export const AMENDMENT_CONTRACT_ERP_ID = 'e2e-contract-amend';
export const LIMIT_CONTRACT_ERP_ID = 'e2e-contract-limit';

// Own counterparties and contracts, so amendments, open limit requests and the special terms partner never touch other specs' data.
export const contractsSeedRecords = [
    {
        type: 'erpUser' as const,
        data: {
            erpId: DIRECTOR_ERP_ID,
            email: MANAGER_ACCOUNTS.generalDirector.username,
            fullName: 'Director',
        },
    },
    {
        type: 'counterparty' as const,
        data: {
            erpId: CONTRACTS_COUNTERPARTY.erpId,
            legalName: `${CONTRACTS_COUNTERPARTY.shortName} LLC`,
            shortName: CONTRACTS_COUNTERPARTY.shortName,
            inn: '5100000077',
            creditLimit: 100000,
            creditBalance: 0,
            paymentDelayDays: 30,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
        },
    },
    {
        type: 'contract' as const,
        data: {
            erpId: AMENDMENT_CONTRACT_ERP_ID,
            counterpartyErpId: CONTRACTS_COUNTERPARTY.erpId,
            name: 'E2E amendment contract',
            organizationId: 'e2e-org-001',
            priceTypeId: 'WHOLESALE',
            isActive: true,
        },
    },
    {
        type: 'contract' as const,
        data: {
            erpId: LIMIT_CONTRACT_ERP_ID,
            counterpartyErpId: CONTRACTS_COUNTERPARTY.erpId,
            name: 'E2E limit contract',
            organizationId: 'e2e-org-001',
            priceTypeId: 'WHOLESALE',
            creditLimit: '100000',
            debtDaysLimit: 14,
            isActive: true,
        },
    },
    {
        type: 'counterparty' as const,
        data: {
            erpId: TERMS_COUNTERPARTY.erpId,
            legalName: `${TERMS_COUNTERPARTY.shortName} LLC`,
            shortName: TERMS_COUNTERPARTY.shortName,
            inn: '5100000078',
            creditLimit: 100000,
            creditBalance: 0,
            paymentDelayDays: 30,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
        },
    },
    {
        type: 'contract' as const,
        data: {
            erpId: TERMS_CONTRACT_ERP_ID,
            counterpartyErpId: TERMS_COUNTERPARTY.erpId,
            name: 'E2E terms contract',
            organizationId: 'e2e-org-001',
            priceTypeId: 'WHOLESALE',
            isActive: true,
        },
    },
];
