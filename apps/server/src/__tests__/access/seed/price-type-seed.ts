import { gqlOk } from '../harness/graphql';
import { readBranches } from './branch-seed';
import type { ImportTarget } from './erp-import-seed';
import { deliverToInbox, runSql } from './inbox-seed';
import {
    BRANCH_PRICE_TYPE,
    GRANTS,
    PRICED_PRODUCT,
    PRICE_TYPES,
    grantJustification,
    type GrantKey,
} from './fixture-plan';
import { seedGrantPair } from './grant-seed';

type Call = <T>(query: string, variables?: Record<string, unknown>) => Promise<T>;

// Tax zone and rate are Vendure system config (seed-erp.mjs carve-out); the orders seed may have set them already.
async function ensureTaxZone(call: Call): Promise<void> {
    const channel = await call<{
        activeChannel: { id: string; defaultTaxZone: { id: string } | null };
    }>(`{ activeChannel { id defaultTaxZone { id } } }`);
    if (channel.activeChannel.defaultTaxZone) return;
    const zone = await call<{ createZone: { id: string } }>(
        `mutation { createZone(input: { name: "Access price zone", memberIds: [] }) { id } }`,
    );
    const categories = await call<{ taxCategories: { items: { id: string }[] } }>(
        `{ taxCategories { items { id } } }`,
    );
    const categoryId =
        categories.taxCategories.items[0]?.id ??
        (
            await call<{ createTaxCategory: { id: string } }>(
                `mutation { createTaxCategory(input: { name: "Standard", isDefault: true }) { id } }`,
            )
        ).createTaxCategory.id;
    await call(
        `mutation($z: ID!, $c: ID!) { createTaxRate(input: { name: "Access 22%", enabled: true,
            value: 22, categoryId: $c, zoneId: $z }) { id } }`,
        { z: zone.createZone.id, c: categoryId },
    );
    await call(
        `mutation($id: ID!, $z: ID!) { updateChannel(input: { id: $id, defaultTaxZoneId: $z }) {
            ... on Channel { id } } }`,
        { id: channel.activeChannel.id, z: zone.createZone.id },
    );
}

async function makeCustomerVisible(database: string, codes: string[]): Promise<void> {
    const updated = await runSql(
        database,
        `UPDATE price_type SET visibility = 'customer' WHERE code = ANY($1::varchar[])`,
        [codes],
    );
    if (updated !== codes.length) throw new Error('Price types were not created');
}

async function seedPrices(target: ImportTarget, superadmin: string): Promise<void> {
    await ensureTaxZone((query, variables) =>
        gqlOk(target.baseUrl, 'admin-api', query, variables, superadmin),
    );
    // The ERP stream names the type and the code follows from the name; visibility has no product path, so the throwaway database is updated.
    await deliverToInbox(
        target.database,
        [PRICE_TYPES.a, PRICE_TYPES.b].map(code => ({
            stream: 'price-type' as const,
            entityId: code,
            fields: { name: code, isActive: true },
        })),
    );
    await makeCustomerVisible(target.database, [PRICE_TYPES.a, PRICE_TYPES.b]);
    const productId = `ext-${PRICED_PRODUCT.sku}`;
    await deliverToInbox(target.database, [
        {
            stream: 'product',
            entityId: productId,
            fields: { sku: PRICED_PRODUCT.sku, name: 'Access priced product', isActive: true },
        },
        {
            stream: 'storage-location',
            entityId: `access-sl-${PRICED_PRODUCT.sku}`,
            fields: { productId, organizationId: 'access-org' },
        },
        ...(Object.keys(PRICE_TYPES) as (keyof typeof PRICE_TYPES)[]).map(key => ({
            stream: 'price' as const,
            entityId: `${productId}:${PRICE_TYPES[key]}`,
            fields: {
                productId,
                priceTypeId: PRICE_TYPES[key],
                value: String(PRICED_PRODUCT.prices[key]),
                isActive: true,
            },
        })),
    ]);
    const types = await gqlOk<{ priceTypes: { id: string; code: string }[] }>(
        target.baseUrl,
        'admin-api',
        `{ priceTypes { id code } }`,
        undefined,
        superadmin,
    );
    const branches = await readBranches(target, superadmin);
    for (const key of ['a', 'b'] as const) {
        const typeId = types.priceTypes.find(t => t.code === BRANCH_PRICE_TYPE[key])?.id;
        const branchId = branches[key].id;
        if (!typeId || !branchId) throw new Error(`Branch ${key} or its price type is missing`);
        await gqlOk(
            target.baseUrl,
            'admin-api',
            `mutation($b: String!, $t: String!) { setBranchSettings(branchId: $b, defaultPriceTypeId: $t,
                visiblePriceTypeIds: [$t], defaultWarehouseId: "access-placeholder") { id } }`,
            { b: branchId, t: typeId },
            superadmin,
        );
    }
}

// A grant is filed by an administrator with an ERP id; the superadmin, who may use every price type, has one only while filing.
async function seedGrants(target: ImportTarget, superadmin: string): Promise<void> {
    const setErpId = (value: string | null): Promise<number> =>
        runSql(
            target.database,
            `UPDATE administrator SET "customFieldsErpid" = $1 WHERE "emailAddress" = 'superadmin'`,
            [value],
        );
    await setErpId('access-emp-superadmin');
    try {
        for (const key of Object.keys(GRANTS) as GrantKey[])
            await seedGrantPair(target, superadmin, {
                key,
                priceTypeCode: GRANTS[key].code,
                justification: grantJustification(key),
            });
    } finally {
        await setErpId(null);
    }
}

export async function seedPriceTypes(target: ImportTarget, superadmin: string): Promise<void> {
    await seedPrices(target, superadmin);
    await seedGrants(target, superadmin);
}
