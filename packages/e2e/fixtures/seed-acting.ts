export const ACTING_NO_LOGIN = {
    erpId: 'e2e-cnt-acting-nologin',
    shortName: 'Acting No Login Ltd',
};

// An ERP-only counterparty with no portal customer; its contract is what an order needs (#506).
export const actingSeedRecords = [
    {
        type: 'counterparty' as const,
        data: {
            erpId: ACTING_NO_LOGIN.erpId,
            legalName: `${ACTING_NO_LOGIN.shortName} LLC`,
            shortName: ACTING_NO_LOGIN.shortName,
            inn: '5100000088',
            creditLimit: 100000,
            creditBalance: 0,
            paymentDelayDays: 14,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
        },
    },
    {
        type: 'contract' as const,
        data: {
            erpId: 'e2e-contract-acting-nologin',
            counterpartyErpId: ACTING_NO_LOGIN.erpId,
            name: 'E2E acting contract',
            organizationId: 'e2e-org-001',
            priceTypeId: 'WHOLESALE',
            creditLimit: '100000',
            debtDaysLimit: 14,
            isActive: true,
        },
    },
];
