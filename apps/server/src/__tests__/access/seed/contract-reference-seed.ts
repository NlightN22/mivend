import { Client } from 'pg';

import { testDbConnection } from '../harness/test-database';

// The contract reference check reads rows only the ERP streams fill (currency, price type ERP id), inserted directly; throwaway access DB only.
export async function seedContractReferences(database: string): Promise<void> {
    const client = new Client({ ...testDbConnection(), database });
    await client.connect();
    try {
        await client.query(
            `INSERT INTO currency_record ("entityId", code, "isActive") VALUES ('access-currency-rub', 'RUB', true)`,
        );
        await client.query(
            `UPDATE price_type SET "externalId" = code WHERE "externalId" IS NULL AND code LIKE 'access-pt-%'`,
        );
    } finally {
        await client.end();
    }
}
