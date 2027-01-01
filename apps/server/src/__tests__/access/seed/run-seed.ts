import { login } from '../harness/graphql';
import { COUNTERPARTIES, PORTAL_CUSTOMERS, counterpartyErpId } from './fixture-plan';
import { seedApprovals } from './approval-seed';
import { seedExternalApprovals } from './external-approval-seed';
import { seedCategories } from './category-seed';
import { seedDiscountSetups } from './discount-setup-seed';
import { seedDocuments } from './document-seed';
import { seedErpDocuments } from './erp-document-seed';
import { seedGrantedDiscounts } from './granted-discount-seed';
import { seedSalesDocuments } from './sales-document-seed';
import { seedGapClients } from './gap-seed';
import { seedHistory } from './history-seed';
import { seedContractReferences } from './contract-reference-seed';
import { seedNotifications } from './notification-seed';
import { seedMasterData } from './master-data-seed';
import { seedPortalCustomers } from './customer-seed';
import { seedPriceTypes } from './price-type-seed';
import { restorePlacementPolicy, seedOrders } from './orders-seed';
import { seedPointOverride, seedRelations } from './relations-seed';
import { seedSettlements } from './settlement-seed';
import { readPoints, readSeedIds, type SeedIds } from './seed-ids';
import { seedClientPoints } from './client-seed';
import { mapDepartments, readBranches } from './branch-seed';
import { seedHierarchy } from './hierarchy-seed';
import { seedStaff } from './staff-seed';

export const SUPERADMIN = { username: 'superadmin', password: 'access-superadmin' };

export async function runAccessSeed(baseUrl: string, database: string): Promise<SeedIds> {
    const superadmin = await login(baseUrl, 'admin-api', SUPERADMIN.username, SUPERADMIN.password);
    const target = { baseUrl, database };
    await seedMasterData(target, superadmin, database);
    await seedGapClients(target, superadmin);
    await seedDiscountSetups(target);
    await seedStaff(target, superadmin);
    await seedHierarchy(database);
    await mapDepartments(target, superadmin, await readBranches(target, superadmin));
    const base = await readSeedIds(baseUrl, superadmin);
    await seedRelations(baseUrl, superadmin, base);
    await seedClientPoints(
        target,
        COUNTERPARTIES.map(c => counterpartyErpId(c.key)),
    );
    const ids = { ...base, points: await readPoints(baseUrl, superadmin) };
    await seedPointOverride(baseUrl, superadmin, ids);
    await seedHistory(baseUrl, superadmin, ids);
    await seedPortalCustomers(
        target,
        superadmin,
        PORTAL_CUSTOMERS.map(c => ({
            email: c.email,
            lastName: c.counterparty,
            counterpartyErpId: counterpartyErpId(c.counterparty),
        })),
    );
    const ordering = await seedOrders(target, superadmin, ids.points);
    await restorePlacementPolicy(baseUrl, superadmin);
    await seedPriceTypes(target, superadmin);
    const approvals = await seedApprovals(target, baseUrl, superadmin);
    await seedCategories(target, superadmin);
    await seedSettlements(target);
    await seedErpDocuments(database);
    await seedSalesDocuments(database, ordering.orders);
    await seedGrantedDiscounts(database);
    await seedDocuments(target, superadmin, ids.counterparties);
    await seedNotifications(database, ordering.orders, ids.counterparties);
    await seedContractReferences(database);
    await seedExternalApprovals(database, ordering.orders);
    return { ...ids, ordering, approvals };
}
