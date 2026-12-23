// Catalog and master data: categories, organizations, manufacturers, products, prices, stock, warehouses, branches.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const asEntries = (stream, items) =>
    items.map(([entityId, fields]) => ({ stream, entityId, fields }));
const slugOf = value =>
    value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
const capitalized = code => code.charAt(0).toUpperCase() + code.slice(1);

// Not expressible through the exchange or the Admin API: reported, never written around.
function gap(what) {
    return async records =>
        console.warn(`  ! ${records.length} ${what} not seeded: no product path`);
}

const EN = 'en';

// Slug, description and the brand facet are staff data: the Admin API sets them on the product the exchange created (the on-sale flag and weight are read-only there).
async function enrichProducts(records, { admin, sql }) {
    const rows = sql(
        `SELECT p."customFieldsExternalid" || '|' || p.id || '|' || pv.id FROM product p JOIN product_variant pv ON pv."productId" = p.id`,
    )
        .split('\n')
        .filter(Boolean)
        .map(line => line.split('|'));
    const ids = new Map(
        rows.map(([externalId, productId, variantId]) => [externalId, { productId, variantId }]),
    );
    const brands = [...new Set(records.map(r => r.brandCode).filter(Boolean))];
    const facetValueIds = brands.length > 0 ? await ensureBrandValues(admin, brands) : new Map();
    for (const r of records) {
        const found = ids.get(r.externalId);
        if (!found) throw new Error(`product ${r.externalId} was not created`);
        await admin('mutation($i: UpdateProductInput!) { updateProduct(input: $i) { id } }', {
            i: {
                id: found.productId,
                translations: [
                    {
                        languageCode: EN,
                        name: r.name,
                        slug: r.slug ?? slugOf(r.sku),
                        description: r.description ?? '',
                    },
                ],
            },
        });
        // No product write path for the on-sale flag and the variant unit weight (read-only custom fields; the record's weight is kg per piece); throwaway e2e DB.
        if (r.onSale != null)
            sql(
                `UPDATE product SET "customFieldsOnsale" = ${r.onSale ? 'true' : 'false'} WHERE id = ${found.productId}`,
            );
        if (r.weight != null)
            sql(
                `UPDATE product_variant SET "customFieldsUnitweightkg" = ${Number(r.weight)}, "customFieldsUnitratiotobase" = 1 WHERE id = ${found.variantId}`,
            );
        // The record's own price is the variant's base price (the product stream carries none).
        if (r.price != null)
            await admin(
                'mutation($i: [UpdateProductVariantInput!]!) { updateProductVariants(input: $i) { id } }',
                {
                    i: [{ id: found.variantId, price: Math.round(r.price * 100) }],
                },
            );
        const variant = await admin(
            'query($id: ID!) { productVariant(id: $id) { facetValues { id } } }',
            { id: found.variantId },
        );
        const own = variant.productVariant.facetValues.map(v => v.id);
        const brand = r.brandCode ? facetValueIds.get(r.brandCode) : undefined;
        if (brand)
            await admin(
                'mutation($i: [UpdateProductVariantInput!]!) { updateProductVariants(input: $i) { id } }',
                {
                    i: [{ id: found.variantId, facetValueIds: [...new Set([...own, brand])] }],
                },
            );
    }
}

// The icon is uploaded and set as the category's featured asset through the Admin API.
async function attachIcon({ admin, baseUrl, cookie, repoRoot }, record) {
    const ICON_DIR = join(repoRoot, 'infrastructure/fixtures/category-icons');
    const name = record.iconFile;
    const { collection } = await admin(
        'query($s: String!) { collection(slug: $s) { id featuredAsset { id } } }',
        { s: `cat-${record.erpId}` },
    );
    if (!collection || collection.featuredAsset) return;
    const file = new Blob([readFileSync(join(ICON_DIR, name))], { type: 'image/svg+xml' });
    const form = new FormData();
    form.set(
        'operations',
        JSON.stringify({
            query: 'mutation($f: [CreateAssetInput!]!) { createAssets(input: $f) { ... on Asset { id } ... on ErrorResult { message } } }',
            variables: { f: [{ file: null }] },
        }),
    );
    form.set('map', JSON.stringify({ 0: ['variables.f.0.file'] }));
    form.set('0', file, name);
    const res = await fetch(`${baseUrl}/admin-api`, {
        method: 'POST',
        headers: { Cookie: cookie(), 'Apollo-Require-Preflight': 'true' },
        body: form,
    });
    const json = await res.json();
    const asset = json.data?.createAssets?.[0];
    if (!asset?.id)
        throw new Error(`Icon ${name} was rejected: ${JSON.stringify(json.errors ?? json.data)}`);
    await admin('mutation($i: UpdateCollectionInput!) { updateCollection(input: $i) { id } }', {
        i: { id: collection.id, featuredAssetId: asset.id, assetIds: [asset.id] },
    });
}

async function ensureBrandValues(admin, brands) {
    const found = await admin(
        '{ facets(options: { filter: { code: { eq: "brand" } } }) { items { id values { id code } } } }',
    );
    let facet = found.facets.items[0];
    if (!facet) {
        const created = await admin(
            'mutation($i: CreateFacetInput!) { createFacet(input: $i) { id values { id code } } }',
            {
                i: {
                    code: 'brand',
                    isPrivate: false,
                    translations: [{ languageCode: EN, name: 'Brand' }],
                },
            },
        );
        facet = created.createFacet;
    }
    const known = new Map(facet.values.map(v => [v.code, v.id]));
    const missing = brands.filter(b => !known.has(b));
    if (missing.length > 0) {
        const created = await admin(
            'mutation($i: [CreateFacetValueInput!]!) { createFacetValues(input: $i) { id code } }',
            {
                i: missing.map(code => ({
                    facetId: facet.id,
                    code,
                    translations: [{ languageCode: EN, name: capitalized(code) }],
                })),
            },
        );
        for (const v of created.createFacetValues) known.set(v.code, v.id);
    }
    return known;
}

const BRANCH_NAMES = { 'branch-central': 'Central branch', 'branch-east': 'East branch' };

// A branch created through the Admin API has a generated ERP id; the seed's own names find it again.
export async function branchErpIdOf({ admin, state }, legacyErpId) {
    if (state.branchErpIds.has(legacyErpId)) return state.branchErpIds.get(legacyErpId);
    const { branches } = await admin('{ branches { erpId name } }');
    const found = branches.find(
        b => b.name === BRANCH_NAMES[legacyErpId] || b.erpId === legacyErpId,
    );
    if (!found) throw new Error(`Branch ${legacyErpId} is missing`);
    state.branchErpIds.set(legacyErpId, found.erpId);
    return found.erpId;
}

async function organizationErpIds({ admin }) {
    const { organizationRequisites } = await admin('{ organizationRequisites { id erpId } }');
    return new Map(organizationRequisites.map(o => [Number(o.id), o.erpId]));
}

export const catalogHandlers = {
    async category(records, ctx) {
        const { deliver } = ctx;
        deliver(
            asEntries(
                'category',
                records.map(r => [
                    r.erpId,
                    {
                        name: r.name,
                        ...(r.parentErpId ? { parentId: r.parentErpId } : {}),
                        isActive: r.isActive ?? true,
                        isDeleted: r.isDeleted ?? false,
                    },
                ]),
            ),
        );
        for (const r of records.filter(x => x.iconFile)) await attachIcon(ctx, r);
    },

    async organizationRequisites(records, { deliver }) {
        const messages = [];
        for (const r of records) {
            messages.push(
                ...asEntries('bank', [
                    [
                        `${r.erpId}-bank`,
                        {
                            name: r.bankName ?? 'Bank',
                            bik: r.bankBik ?? '000000000',
                            correspondentAccount: r.correspondentAccount,
                            isActive: true,
                        },
                    ],
                ]),
                ...asEntries('bank-account', [
                    [
                        `${r.erpId}-account`,
                        {
                            accountNumber: r.bankAccount ?? '00000000000000000000',
                            bankId: `${r.erpId}-bank`,
                            ownerId: r.erpId,
                            ownerType: 'organization',
                            isActive: true,
                        },
                    ],
                ]),
                ...asEntries('organization', [
                    [
                        r.erpId,
                        {
                            name: r.legalName,
                            legalName: r.legalName,
                            inn: r.inn,
                            kpp: r.kpp,
                            ogrn: r.ogrn,
                            isActive: true,
                            mainBankAccountId: `${r.erpId}-account`,
                        },
                    ],
                ]),
            );
        }
        deliver(messages);
        deliver(
            records
                .filter(r => r.legalAddress)
                .map(r => ({
                    stream: 'contact-info',
                    entityId: r.erpId,
                    fields: { rows: [{ type: { name: 'Адрес' }, presentation: r.legalAddress }] },
                })),
        );
    },

    async manufacturer(records, { deliver }) {
        deliver(
            asEntries(
                'manufacturer',
                records.map(r => [r.code, { name: r.name, isActive: true }]),
            ),
        );
    },

    // The stream product has no price, stock or organization: those arrive as their own messages.
    async product(records, ctx) {
        const orgs = records.some(r => r.organizationId != null)
            ? await organizationErpIds(ctx)
            : new Map();
        ctx.deliver(
            asEntries(
                'product',
                records.map(r => [
                    r.externalId,
                    {
                        sku: r.sku,
                        name: r.name,
                        ...(r.fullName ? { fullName: r.fullName } : {}),
                        ...(r.manufacturerPartNumber
                            ? { manufacturerPartNumber: r.manufacturerPartNumber }
                            : {}),
                        ...(r.categoryCode ? { categoryId: r.categoryCode } : {}),
                        ...(r.manufacturerCode ? { manufacturer: r.manufacturerCode } : {}),
                        isActive: r.enabled ?? true,
                    },
                ]),
            ),
        );
        ctx.deliver(
            records
                .filter(r => r.organizationId != null && orgs.get(Number(r.organizationId)))
                .map(r => ({
                    stream: 'storage-location',
                    entityId: `seed-sl-${r.externalId}`,
                    fields: {
                        productId: r.externalId,
                        organizationId: orgs.get(Number(r.organizationId)),
                        warehouseId: 'wh-central',
                    },
                })),
        );
        // The organization holds plenty, so the ERP's organization-stock check stays quiet; the demo seed scripts override these rows by entity id.
        ctx.deliver(
            asEntries(
                'stock-organization',
                records
                    .filter(r => r.organizationId != null && orgs.get(Number(r.organizationId)))
                    .map(r => [
                        `seed-so-${r.externalId}-${orgs.get(Number(r.organizationId))}`,
                        {
                            productId: r.externalId,
                            organizationId: orgs.get(Number(r.organizationId)),
                            quantity: 1000000,
                            isActive: true,
                        },
                    ]),
            ),
        );
        await enrichProducts(records, ctx);
    },

    // No product write path for OEM cross-references; throwaway e2e DB.
    async crossReference(records, { sql }) {
        const quote = v => `'${String(v).replace(/'/g, "''")}'`;
        for (const r of records) {
            const productId = sql(
                `SELECT id FROM product WHERE "customFieldsExternalid" = ${quote(r.externalId)}`,
            );
            if (!productId) throw new Error(`crossReference: product ${r.externalId} is missing`);
            sql(`DELETE FROM product_cross_reference WHERE "productId" = ${productId}`);
            for (const ref of r.refs)
                sql(
                    `INSERT INTO product_cross_reference ("productId", "oemCode", "oemBrand") VALUES (${productId}, ${quote(ref.oemCode)}, ${quote(ref.oemBrand)})`,
                );
        }
    },

    async priceType(records, { deliver, sql }) {
        for (const r of records) {
            const existing = sql(
                `SELECT code FROM price_type WHERE code = '${r.code}' AND "externalId" IS NULL`,
            );
            if (existing)
                sql(`UPDATE price_type SET "externalId" = '${r.code}' WHERE code = '${r.code}'`);
            else {
                deliver([
                    {
                        stream: 'price-type',
                        entityId: r.code,
                        fields: {
                            name: r.name ?? r.code,
                            isActive: true,
                            ...(r.isPurchase
                                ? {
                                      isPurchasePriceType: true,
                                      ceilingPriceMultiplier: r.ceilingMultiplier ?? 1,
                                  }
                                : {}),
                        },
                    },
                ]);
                sql(`UPDATE price_type SET code = '${r.code}' WHERE "externalId" = '${r.code}'`);
            }
            if (r.visibility)
                sql(
                    `UPDATE price_type SET visibility = '${r.visibility}' WHERE code = '${r.code}'`,
                );
        }
    },

    async price(records, { deliver, sql }) {
        const codes = [...new Set(records.map(r => r.priceTypeCode))].map(c => `'${c}'`).join(',');
        sql(
            `UPDATE price_type SET "externalId" = code WHERE "externalId" IS NULL AND code IN (${codes})`,
        );
        deliver(
            records.map(r => ({
                stream: 'price',
                entityId: `${r.productExternalId}:${r.priceTypeCode}`,
                fields: {
                    productId: r.productExternalId,
                    priceTypeId: r.priceTypeCode,
                    value: String(r.price),
                    isActive: true,
                },
            })),
        );
    },

    async stock(records, { deliver, sql }) {
        const bySku = new Map(
            sql(
                `SELECT pv.sku || '|' || p."customFieldsExternalid" FROM product_variant pv JOIN product p ON p.id = pv."productId"`,
            )
                .split('\n')
                .filter(Boolean)
                .map(line => line.split('|')),
        );
        deliver(
            records.map(r => {
                const productId = r.productExternalId ?? bySku.get(r.sku);
                if (!productId) throw new Error(`stock: no product for sku ${r.sku}`);
                const warehouse = r.warehouseErpId ?? 'wh-central';
                return {
                    stream: 'stock',
                    entityId: `seed-stock-${productId}-${warehouse}`,
                    fields: {
                        productId,
                        warehouseId: warehouse,
                        quantity: r.stockOnHand,
                        availableQuantity: r.stockOnHand,
                    },
                };
            }),
        );
    },

    async warehouse(records, ctx) {
        const erpIds = await Promise.all(records.map(r => branchErpIdOf(ctx, r.branchErpId)));
        ctx.deliver(
            asEntries(
                'warehouse',
                records.map((r, i) => [
                    r.erpId,
                    { name: r.name, departmentId: erpIds[i], isActive: r.isActive ?? true },
                ]),
            ),
        );
    },

    async department(records, { deliver }) {
        deliver(
            asEntries(
                'department',
                records.map(r => [
                    r.erpId,
                    {
                        name: r.name,
                        ...(r.parentErpId ? { parentId: r.parentErpId } : {}),
                        isActive: true,
                    },
                ]),
            ),
        );
    },

    async position(records, { deliver }) {
        deliver(
            asEntries(
                'position',
                records.map(r => [r.erpId, { name: r.name, isActive: r.isActive ?? true }]),
            ),
        );
    },

    async orderStatus(records, { deliver }) {
        deliver(
            asEntries(
                'order-status',
                records.map(r => [r.code, { ...r, version: undefined }]),
            ),
        );
    },

    async branch(records, { admin, state }) {
        for (const r of records) {
            const { branches } = await admin('{ branches { id erpId name } }');
            let found = branches.find(b => b.name === r.name);
            if (!found) {
                await admin('mutation($n: String!) { createBranch(name: $n) { id } }', {
                    n: r.name,
                });
                found = (await admin('{ branches { id erpId name } }')).branches.find(
                    b => b.name === r.name,
                );
            }
            state.branchErpIds.set(r.erpId, found.erpId);
        }
    },

    async departmentBranch(records, { admin, state }) {
        const { branches } = await admin('{ branches { id erpId } }');
        for (const r of records) {
            const erpId = state.branchErpIds.get(r.branchErpId) ?? r.branchErpId;
            const branch = branches.find(b => b.erpId === erpId);
            if (!branch) throw new Error(`departmentBranch: branch ${r.branchErpId} is missing`);
            await admin(
                'mutation($d: String!, $b: String!) { setDepartmentBranch(departmentErpId: $d, branchId: $b) }',
                { d: r.departmentErpId, b: branch.id },
            );
        }
    },

    async storageLocation(records, { deliver }) {
        deliver(
            asEntries(
                'storage-location',
                records.map(r => [
                    r.entityId,
                    {
                        productId: r.productErpId,
                        organizationId: r.organizationErpId,
                        warehouseId: r.warehouseErpId,
                    },
                ]),
            ),
        );
    },

    async stockOrganization(records, { deliver }) {
        deliver(
            asEntries(
                'stock-organization',
                records.map(r => [
                    r.entityId,
                    {
                        productId: r.productErpId,
                        organizationId: r.organizationErpId,
                        quantity: r.quantity,
                        isActive: true,
                    },
                ]),
            ),
        );
    },
};
