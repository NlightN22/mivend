import type { CreditFacts } from '../../types';

export const creditFacts: CreditFacts = {
    orderUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    orderCode: 'ORD-100',
    currency: 'RUB',
    orderTotalKopecks: 12_345_67,
    counterpartyErpId: 'counterparty-erp-1',
    counterpartyId: 41,
    counterpartyName: 'Customer 123 LLC',
    managerErpId: 'manager-erp-1',
    creditLimitRubles: 100_000,
    creditBalanceRubles: 80_000,
    openUnconfirmedRubles: 5_000.5,
    overdueDays: 12,
    overdueAmountKopecks: 30_000,
};

// Debt 95000.50 + order 12345.67 is above the limit 100000: the amount control fires.
export const excessFacts: CreditFacts = { ...creditFacts, creditBalanceRubles: 90_000 };

export const bodyOptions = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
