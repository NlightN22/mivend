import { Client } from 'pg';

import { testDbConnection } from '../harness/test-database';
import {
    counterpartyErpId,
    type CounterpartyKey,
    GRANTED_DISCOUNT_AMOUNT_MINOR as AMOUNT,
    GRANTED_DISCOUNT_NUMBERS as N,
    GRANTED_DISCOUNT_SECRET_CONDITION,
    SALES_DOC_ORDER_ERP_ID,
} from './fixture-plan';

interface Shipment {
    erpId: string;
    number: string;
    counterparty: CounterpartyKey;
    posted: boolean;
}

const SHIPMENTS: Shipment[] = [
    { erpId: 'gd-sale-a', number: N.own, counterparty: 'a-own', posted: true },
    { erpId: 'gd-sale-a-unposted', number: N.ownUnposted, counterparty: 'a-own', posted: false },
    { erpId: 'gd-sale-b', number: N.foreign, counterparty: 'b-own', posted: true },
];

// Realizations carry no deal or basis, so the order cards of the document seed stay as they are.
export async function seedGrantedDiscounts(database: string): Promise<void> {
    const client = new Client({ ...testDbConnection(), database });
    await client.connect();
    try {
        const {
            rows: [{ erp }],
        } = await client.query(
            `SELECT p."customFieldsExternalid" AS erp FROM product p
              WHERE p."customFieldsExternalid" IS NOT NULL ORDER BY p.id LIMIT 1`,
        );
        for (const s of SHIPMENTS) {
            await client.query(
                `INSERT INTO erp_sales_document (kind, "erpId", "sourceVersion", number, date, posted, "deletionMarked", "isDeleted", attributes, "counterpartyId", currency)
                 VALUES ('goods-and-services-sale', $1, '1', $2, '2026-01-03', $3, false, false, '{}', $4, 'RUB')`,
                [s.erpId, s.number, s.posted, counterpartyErpId(s.counterparty)],
            );
        }
        const facts = [
            ['gd-1', 'gd-sale-a', 'a-own', 12.5, GRANTED_DISCOUNT_SECRET_CONDITION],
            ['gd-2', 'gd-sale-a-unposted', 'a-own', 77, null],
            ['gd-3', 'gd-sale-b', 'b-own', AMOUNT.foreign / 100, null],
        ] as const;
        for (const [erpId, doc, key, amount, condition] of facts) {
            await client.query(
                `INSERT INTO granted_discount ("erpId", "sourceDocumentId", "counterpartyErpId", "productErpId", "orderEntityId", "discountRuleRecipientId", condition, "discountAmount", "sourceVersion", "isDeleted")
                 VALUES ($1, $2, $3, $4, $5, 'rule-1', $6, $7, '1', false)`,
                [
                    erpId,
                    doc,
                    counterpartyErpId(key),
                    erp,
                    SALES_DOC_ORDER_ERP_ID[key],
                    condition,
                    amount,
                ],
            );
        }
    } finally {
        await client.end();
    }
}
