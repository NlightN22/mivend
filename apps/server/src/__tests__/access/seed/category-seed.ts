import type { SyntheticMessage } from '@mivend/plugin-erp-integration';

import { gqlOk } from '../harness/graphql';
import type { ImportTarget } from './erp-import-seed';
import { deliverToInbox } from './inbox-seed';
import { BRANCHES, WAREHOUSE_PREFIX } from './fixture-plan';
import {
    CATEGORY_PLAN,
    PLACEHOLDER_CATEGORY,
    categoryName,
    categoryRootOf,
    categorySku,
    categorySlug,
} from './category-plan';

const LIST = `{ collections(options: { take: 100 }) { items { id slug isPrivate } } }`;

async function waitForVisibility(baseUrl: string, superadmin: string): Promise<void> {
    const expected = new Map(CATEGORY_PLAN.map(c => [categorySlug(c.erpId), !c.visible]));
    expected.set(categorySlug(PLACEHOLDER_CATEGORY), true);
    const deadline = Date.now() + 30_000;
    for (;;) {
        const result = await gqlOk<{
            collections: { items: { slug: string; isPrivate: boolean }[] };
        }>(baseUrl, 'admin-api', LIST, undefined, superadmin);
        const actual = new Map(result.collections.items.map(c => [c.slug, c.isPrivate]));
        const wrong = [...expected].filter(([slug, isPrivate]) => actual.get(slug) !== isPrivate);
        if (wrong.length === 0) return;
        if (Date.now() > deadline)
            throw new Error(`Category visibility did not settle: ${JSON.stringify(wrong)}`);
        await new Promise(resolve => setTimeout(resolve, 500));
    }
}

const ROOT_SKUS = `query($s: String!) { collection(slug: $s) { productVariants(options: { take: 100 }) { items { sku } } } }`;

// Collection contents are filled by the worker's apply-collection-filters job.
async function waitForRootContents(baseUrl: string, superadmin: string): Promise<void> {
    const expected = CATEGORY_PLAN.filter(c => categoryRootOf(c.erpId) === 'vis-root').length;
    const deadline = Date.now() + 60_000;
    for (;;) {
        const result = await gqlOk<{ collection: { productVariants: { items: unknown[] } } }>(
            baseUrl,
            'admin-api',
            ROOT_SKUS,
            { s: categorySlug('vis-root') },
            superadmin,
        );
        if (result.collection.productVariants.items.length === expected) return;
        if (Date.now() > deadline) throw new Error('Collection contents did not settle');
        await new Promise(resolve => setTimeout(resolve, 500));
    }
}

export async function seedCategories(target: ImportTarget, superadmin: string): Promise<void> {
    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(target.baseUrl, 'admin-api', query, variables, superadmin);
    const warehouse = `${WAREHOUSE_PREFIX}${BRANCHES.a}`;
    const messages: SyntheticMessage[] = [
        ...CATEGORY_PLAN.map(plan => ({
            stream: 'category' as const,
            entityId: plan.erpId,
            fields: {
                name: categoryName(plan.erpId),
                ...(plan.parent ? { parentId: plan.parent } : {}),
                isActive: plan.isActive ?? true,
                isDeleted: plan.isDeleted ?? false,
            },
        })),
        ...CATEGORY_PLAN.flatMap(plan => {
            const productId = `ext-${categorySku(plan.erpId)}`;
            return [
                {
                    stream: 'product' as const,
                    entityId: productId,
                    fields: {
                        sku: categorySku(plan.erpId),
                        name: `Product of ${plan.erpId}`,
                        categoryId: plan.erpId,
                        isActive: true,
                    },
                },
                {
                    stream: 'storage-location' as const,
                    entityId: `access-sl-${categorySku(plan.erpId)}`,
                    fields: { productId, organizationId: 'access-org', warehouseId: warehouse },
                },
                {
                    stream: 'stock' as const,
                    entityId: `access-stock-${categorySku(plan.erpId)}`,
                    fields: {
                        productId,
                        warehouseId: warehouse,
                        quantity: 10,
                        availableQuantity: 10,
                    },
                },
                {
                    stream: 'price' as const,
                    entityId: `${productId}:RETAIL`,
                    fields: { productId, priceTypeId: 'RETAIL', value: '100', isActive: true },
                },
            ];
        }),
    ];
    await deliverToInbox(target.database, messages);
    const all = await call<{ collections: { items: { id: string; slug: string }[] } }>(LIST);
    for (const plan of CATEGORY_PLAN.filter(c => c.override)) {
        const target = all.collections.items.find(c => c.slug === categorySlug(plan.erpId));
        if (!target) throw new Error(`Collection ${plan.erpId} is missing`);
        await call(
            `mutation($id: ID!, $o: String, $p: Boolean) { updateCollection(input: { id: $id, isPrivate: $p, customFields: { visibilityOverride: $o } }) { id } }`,
            { id: target.id, o: plan.override, p: plan.override === 'hidden' },
        );
    }
    await waitForVisibility(target.baseUrl, superadmin);
    await waitForRootContents(target.baseUrl, superadmin);
}
