import { Client } from 'pg';

import { testDbConnection } from '../harness/test-database';
import { readBranches } from './branch-seed';
import { seedClients } from './client-seed';
import { seedPortalCustomers } from './customer-seed';
import type { SeedTarget } from './master-data-seed';
import { GAP_PARTNER_NAME } from './partner-seed';
import { GAP_CLIENTS, gapClientName } from './fixture-plan';

export const gapCustomerEmail = (erpId: string): string => `${erpId}@access.test`;

// Binding a customer assigns it a price type, and a bound client always has a partner, so the gap is made afterwards: the type row removed, the link closed for the no-partner reason; throwaway access DB only.
export async function seedGapClients(target: SeedTarget, adminToken: string): Promise<void> {
    const branches = await readBranches(target, adminToken);
    await seedClients(
        target,
        adminToken,
        GAP_CLIENTS.map((c, index) => ({
            erpId: c.erpId,
            name: gapClientName(c.erpId),
            inn: `00000009${index + 10}`,
            mainContractId: null,
            contract: null,
            branchId: branches[c.branch].id,
        })),
    );
    await seedPortalCustomers(
        target,
        adminToken,
        GAP_CLIENTS.map(c => ({
            email: gapCustomerEmail(c.erpId),
            lastName: c.erpId,
            counterpartyErpId: c.erpId,
        })),
        GAP_CLIENTS.map(c => c.erpId),
        GAP_PARTNER_NAME,
    );
    const client = new Client({ ...testDbConnection(), database: target.database });
    await client.connect();
    try {
        const ids = GAP_CLIENTS.map(c => c.erpId);
        await client.query(
            `DELETE FROM customer_price_type WHERE "customerId"::text IN (
                SELECT cu.id::text FROM customer cu JOIN counterparty c
                    ON c.id::text = cu."customFieldsCounterpartyid"::text WHERE c."erpId" = ANY($1))`,
            [ids],
        );
        await client.query(
            `UPDATE partner_counterparty SET "validTo" = now() WHERE "validTo" IS NULL AND "counterpartyId"::text IN (
                SELECT id::text FROM counterparty WHERE "erpId" = ANY($1))`,
            [GAP_CLIENTS.filter(c => c.reason === 'no-partner').map(c => c.erpId)],
        );
    } finally {
        await client.end();
    }
}
