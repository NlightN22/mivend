import { readBranches } from './branch-seed';
import { contractErpId, seedClients } from './client-seed';
import { seedPortalCustomers } from './customer-seed';
import type { ImportTarget } from './erp-import-seed';
import { GAP_CLIENTS, gapClientName } from './fixture-plan';

export const gapCustomerEmail = (erpId: string): string => `${erpId}@access.test`;

// Each reason in price-type-gap.service.ts, built from ERP messages only; each client has a portal customer.
export async function seedGapClients(target: ImportTarget, adminToken: string): Promise<void> {
    const branches = await readBranches(target, adminToken);
    await seedClients(
        target,
        adminToken,
        GAP_CLIENTS.map((c, index) => ({
            erpId: c.erpId,
            name: gapClientName(c.erpId),
            inn: `00000009${index + 10}`,
            mainContractId: c.reason === 'no-main-contract' ? null : contractErpId(c.erpId),
            contract:
                c.reason === 'contract-inactive' || c.reason === 'price-type-not-synced'
                    ? {
                          priceTypeId: 'access-pt-never-synced',
                          isActive: c.reason !== 'contract-inactive',
                          creditLimit: null,
                      }
                    : null,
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
    );
}
