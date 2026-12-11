import { gqlOk } from '../harness/graphql';
import { readBranches } from './branch-seed';
import { seedPortalCustomers } from './customer-seed';
import type { ImportTarget } from './erp-import-seed';
import { deliverToInbox, runSql } from './inbox-seed';
import {
    CUSTOMER_CONTRACTS,
    ORDER_CUSTOMERS,
    PORTAL_CUSTOMERS,
    PRODUCT,
    WAREHOUSES,
    counterpartyErpId,
    orderCustomerEmail,
    saleContractName,
    PRICE_TYPES,
    PRICED_PRODUCT,
    type CounterpartyKey,
} from './fixture-plan';

type Call = <T>(query: string, variables?: Record<string, unknown>) => Promise<T>;

// Country, tax zone and rate are Vendure system config, the same carve-out as in seed-erp.mjs.
async function ensureTax(call: Call): Promise<void> {
    await call(`mutation { createCountry(input: { code: "RU", enabled: true,
        translations: [{ languageCode: en, name: "Russia" }] }) { id } }`);
    const zone = await call<{ createZone: { id: string } }>(
        `mutation { createZone(input: { name: "Access tax zone", memberIds: [] }) { id } }`,
    );
    const category = await call<{ taxCategories: { items: { id: string }[] } }>(
        `{ taxCategories { items { id } } }`,
    );
    let categoryId = category.taxCategories.items[0]?.id;
    if (!categoryId)
        categoryId = (
            await call<{ createTaxCategory: { id: string } }>(
                `mutation { createTaxCategory(input: { name: "Standard", isDefault: true }) { id } }`,
            )
        ).createTaxCategory.id;
    await call(
        `mutation($z: ID!, $c: ID!) { createTaxRate(input: { name: "Standard 22%", enabled: true,
            value: 22, categoryId: $c, zoneId: $z }) { id } }`,
        { z: zone.createZone.id, c: categoryId },
    );
    const channels = await call<{ channels: { items: { id: string }[] } }>(
        `{ channels { items { id } } }`,
    );
    await call(
        `mutation($id: ID!, $z: ID!) { updateChannel(input: { id: $id, defaultTaxZoneId: $z }) {
            ... on Channel { id } } }`,
        { id: channels.channels.items[0].id, z: zone.createZone.id },
    );
}

// Returns the id of the one orderable variant.
export async function seedCatalog(target: ImportTarget, superadmin: string): Promise<string> {
    const call: Call = (query, variables) =>
        gqlOk(target.baseUrl, 'admin-api', query, variables, superadmin);
    await ensureTax(call);
    // Every branch an order can resolve to needs its own stock location to allocate from.
    const branches = await readBranches(target, superadmin);
    await deliverToInbox(
        target.database,
        (['a', 'b', 'default'] as const).map(key => ({
            stream: 'warehouse' as const,
            entityId: WAREHOUSES[key],
            fields: {
                name: `Access warehouse ${key}`,
                departmentId: branches[key].erpId,
                isActive: true,
            },
        })),
    );
    // The purchase type exists before the first order: a line with no known floor would be held for approval.
    await deliverToInbox(target.database, [
        {
            stream: 'price-type',
            entityId: PRICE_TYPES.purchase,
            fields: {
                name: PRICE_TYPES.purchase,
                isActive: true,
                isPurchasePriceType: true,
                ceilingPriceMultiplier: PRICED_PRODUCT.floorMultiplier,
            },
        },
    ]);
    await deliverToInbox(target.database, [
        { stream: 'price-type', entityId: 'RETAIL', fields: { name: 'Retail', isActive: true } },
    ]);
    // The configured default price type code is upper case, a generated code is not.
    const renamed = await runSql(
        target.database,
        `UPDATE price_type SET code = 'RETAIL' WHERE "externalId" = 'RETAIL'`,
    );
    if (renamed !== 1) throw new Error('The default price type was not created');
    const productId = `ext-${PRODUCT.sku}`;
    const stockWarehouse = WAREHOUSES.a;
    await deliverToInbox(target.database, [
        {
            stream: 'product',
            entityId: productId,
            fields: { sku: PRODUCT.sku, name: 'Access product', isActive: true },
        },
        {
            stream: 'storage-location',
            entityId: `access-sl-${PRODUCT.sku}`,
            fields: { productId, organizationId: 'access-org', warehouseId: stockWarehouse },
        },
        {
            stream: 'stock',
            entityId: `access-stock-${PRODUCT.sku}`,
            fields: {
                productId,
                warehouseId: stockWarehouse,
                quantity: PRODUCT.stock,
                availableQuantity: PRODUCT.stock,
            },
        },
        ...(
            [
                ['RETAIL', PRODUCT.price],
                [PRICE_TYPES.purchase, PRODUCT.purchasePrice],
            ] as const
        ).map(([priceTypeId, value]) => ({
            stream: 'price' as const,
            entityId: `${productId}:${priceTypeId}`,
            fields: { productId, priceTypeId, value: String(value), isActive: true },
        })),
    ]);
    await deliverToInbox(
        target.database,
        Object.entries(CUSTOMER_CONTRACTS).map(([cp, erpId]) => ({
            stream: 'contract' as const,
            entityId: erpId,
            fields: {
                name: saleContractName(cp as CounterpartyKey),
                counterpartyId: counterpartyErpId(cp as CounterpartyKey),
                organizationId: 'access-org',
                priceTypeId: 'RETAIL',
                isActive: true,
                isCustomerContract: true,
            },
        })),
    );
    await seedPortalCustomers(
        target,
        superadmin,
        ORDER_CUSTOMERS.filter(
            // customer-branchless is also a portal customer, already created and bound.
            c => !PORTAL_CUSTOMERS.some(p => p.email === orderCustomerEmail(c.key)),
        ).map(c => ({
            email: orderCustomerEmail(c.key),
            lastName: c.key,
            counterpartyErpId: counterpartyErpId(c.counterparty),
        })),
    );
    const variants = await call<{ productVariants: { items: { id: string }[] } }>(
        `query($s: String!) { productVariants(options: { filter: { sku: { eq: $s } } }) { items { id } } }`,
        { s: PRODUCT.sku },
    );
    const variant = variants.productVariants.items[0];
    if (!variant) throw new Error(`Variant ${PRODUCT.sku} was not imported`);
    return variant.id;
}
