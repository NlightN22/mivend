import { login } from '../harness/graphql';
import { seedApprovals } from './approval-seed';
import { seedExternalApprovals } from './external-approval-seed';
import { seedCategories } from './category-seed';
import { seedDiscountSetups } from './discount-setup-seed';
import { seedDocuments } from './document-seed';
import { seedErpDocuments } from './erp-document-seed';
import { seedSalesDocuments } from './sales-document-seed';
import { seedGapClients } from './gap-seed';
import { seedHistory } from './history-seed';
import { seedContractReferences } from './contract-reference-seed';
import { seedNotifications } from './notification-seed';
import { seedMasterData } from './erp-import-seed';
import { seedPortalCustomers } from './portal-customer-seed';
import { seedPriceTypes } from './price-type-seed';
import { restorePlacementPolicy, seedOrders } from './orders-seed';
import { seedRelations } from './relations-seed';
import { seedSettlements } from './settlement-seed';
import { readSeedIds, type SeedIds } from './seed-ids';
import { seedHierarchy } from './hierarchy-seed';
import { seedStaff } from './staff-seed';

export const SUPERADMIN = { username: 'superadmin', password: 'access-superadmin' };

export async function runAccessSeed(
    baseUrl: string,
    importToken: string,
    database: string,
): Promise<SeedIds> {
    const superadmin = await login(baseUrl, 'admin-api', SUPERADMIN.username, SUPERADMIN.password);
    const target = { baseUrl, token: importToken, database };
    await seedMasterData(target, superadmin, database);
    await seedGapClients(target, superadmin);
    await seedDiscountSetups(target);
    await seedStaff(target, superadmin);
    await seedHierarchy(database);
    const ids = await readSeedIds(baseUrl, superadmin);
    await seedRelations(baseUrl, superadmin, ids);
    await seedHistory(baseUrl, superadmin, ids);
    await seedPortalCustomers(target);
    const ordering = await seedOrders(target, superadmin, ids.points);
    await restorePlacementPolicy(baseUrl, superadmin);
    await seedPriceTypes(target, superadmin);
    const approvals = await seedApprovals(target, baseUrl, superadmin);
    await seedCategories(target, superadmin);
    await seedSettlements(target);
    await seedErpDocuments(database);
    await seedSalesDocuments(database, ordering.orders);
    await seedDocuments(target, superadmin, ids.counterparties);
    await seedNotifications(database, ordering.orders);
    await seedContractReferences(database);
    await seedExternalApprovals(database, ordering.orders);
    return { ...ids, ordering, approvals };
}
