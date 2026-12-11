import type { ImportTarget } from './erp-import-seed';
import { deliverToInbox } from './inbox-seed';
import {
    CUSTOMER_CONTRACTS,
    CUSTOMERS,
    SETTLEMENT_NUMBERS,
    SETTLEMENT_TYPES,
    counterpartyErpId,
    type SettlementCategory,
} from './fixture-plan';

const CATEGORIES: SettlementCategory[] = ['sale', 'payment'];

// A sale and a payment document plus a balance on each customer's sale contract.
export async function seedSettlements(target: ImportTarget): Promise<void> {
    const accounts = CUSTOMERS.map(c => ({
        customer: c.key,
        counterpartyErpId: counterpartyErpId(c.counterparty),
        contractErpId: CUSTOMER_CONTRACTS[c.counterparty]!,
        organizationErpId: 'access-org',
    }));
    await deliverToInbox(target.database, [
        ...CATEGORIES.map((category, i) => ({
            stream: 'settlement-document-type' as const,
            entityId: SETTLEMENT_TYPES[category],
            fields: {
                documentTypeLabel: `Access ${category}`,
                category,
                customerVisible: true,
                sortOrder: i,
            },
        })),
        ...accounts.flatMap(a =>
            CATEGORIES.map(category => ({
                stream: 'settlement-document' as const,
                entityId: `access-settlement-${a.customer}-${category}`,
                fields: {
                    documentType: SETTLEMENT_TYPES[category],
                    documentTypeLabel: `Access ${category}`,
                    number: SETTLEMENT_NUMBERS[a.customer][category],
                    date: '2026-02-01T00:00:00.000Z',
                    entries: [
                        {
                            organizationId: a.organizationErpId,
                            counterpartyId: a.counterpartyErpId,
                            contractId: a.contractErpId,
                            currency: 'RUB',
                            amount: category === 'sale' ? 500 : -200,
                        },
                    ],
                },
            })),
        ),
        ...accounts.map(a => ({
            stream: 'settlement-balance' as const,
            entityId: `access-balance-${a.customer}`,
            fields: {
                organizationId: a.organizationErpId,
                counterpartyId: a.counterpartyErpId,
                contractId: a.contractErpId,
                currency: 'RUB',
                openingDate: '2026-01-01T00:00:00.000Z',
                openingBalance: 0,
                closingBalance: 300,
            },
        })),
    ]);
}
