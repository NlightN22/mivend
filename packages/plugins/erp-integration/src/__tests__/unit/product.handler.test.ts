import { describe, it, expect, vi, Mock } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ProductStreamHandler } from '../../handlers/product.handler';
import { MissingDependencyError } from '../../types';

const lockKeys = vi.hoisted(() => [] as string[]);
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<typeof import('shared')>()),
    // The lock protocol itself is covered by unit-product-backfill.int.test.ts (real Postgres).
    withAggregateLock: (_c: unknown, ctx: unknown, key: unknown, work: (c: unknown) => unknown) => {
        lockKeys.push(String(key));
        return work(ctx);
    },
}));

function makeConnection(existingId: string | undefined): {
    getRepository: ReturnType<typeof vi.fn>;
    withTransaction: (c: unknown, work: (c: unknown) => unknown) => unknown;
} {
    const query = vi.fn().mockResolvedValue(existingId ? [{ id: existingId }] : []);
    return {
        getRepository: vi.fn().mockReturnValue({ query }),
        withTransaction: (c, work) => work(c),
    };
}

function makeTaxCategoryService(
    items: Array<{ id: string; isDefault: boolean; customFields: { erpVatCode?: string | null } }>,
): { findAll: ReturnType<typeof vi.fn> } {
    return { findAll: vi.fn().mockResolvedValue({ items, totalItems: items.length }) };
}

function makeProductTaxCodeFlagService(): { report: ReturnType<typeof vi.fn> } {
    return { report: vi.fn().mockResolvedValue(undefined) };
}

function makeProductCategoryFlagService(): { report: ReturnType<typeof vi.fn> } {
    return { report: vi.fn().mockResolvedValue(undefined) };
}

// Mirrors CategoryStreamHandler's own facet-value shape (code = the category's own entityId).
function makeFacetServices(
    categoryFacetValues: Array<{ id: string | number; code: string }> | undefined,
): {
    facetService: { findByCode: ReturnType<typeof vi.fn> };
    facetValueService: { findByFacetId: ReturnType<typeof vi.fn> };
} {
    const facetService = {
        findByCode: vi
            .fn()
            .mockResolvedValue(
                categoryFacetValues === undefined ? undefined : { id: 'facet-category' },
            ),
    };
    const facetValueService = {
        findByFacetId: vi
            .fn()
            .mockResolvedValue(
                (categoryFacetValues ?? []).map(v => ({ ...v, facetId: 'facet-category' })),
            ),
    };
    return { facetService, facetValueService };
}

function makeManufacturerService(): { ensureReference: ReturnType<typeof vi.fn> } {
    return { ensureReference: vi.fn().mockResolvedValue({ id: 'manufacturer-1' }) };
}

function makeTaxCategoryAutoCreateService(): {
    findOrCreate: ReturnType<typeof vi.fn>;
    ensureDefault: ReturnType<typeof vi.fn>;
} {
    return {
        findOrCreate: vi.fn().mockResolvedValue({ id: 'tax-auto-created' }),
        ensureDefault: vi.fn().mockResolvedValue(undefined),
    };
}

function makeUnitLookupService(): { findByEntityId: ReturnType<typeof vi.fn> } {
    return { findByEntityId: vi.fn().mockResolvedValue(null) };
}

function makeProductAncillaryDataService(): {
    replaceBarcodes: ReturnType<typeof vi.fn>;
    replaceCharacteristics: ReturnType<typeof vi.fn>;
    replaceManufacturerCodes: ReturnType<typeof vi.fn>;
} {
    return {
        replaceBarcodes: vi.fn().mockResolvedValue(undefined),
        replaceCharacteristics: vi.fn().mockResolvedValue(undefined),
        replaceManufacturerCodes: vi.fn().mockResolvedValue(undefined),
    };
}

const DEFAULT_TAX_CATEGORY = { id: 'tax-default', isDefault: true, customFields: {} };

function makeHandler(overrides?: {
    connection?: ReturnType<typeof makeConnection>;
    productService?: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    productVariantService?: {
        getVariantsByProductId: ReturnType<typeof vi.fn>;
        create: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        findOne: ReturnType<typeof vi.fn>;
    };
    taxCategoryService?: { findAll: ReturnType<typeof vi.fn> };
    productTaxCodeFlagService?: { report: ReturnType<typeof vi.fn> };
    facetService?: { findByCode: ReturnType<typeof vi.fn> };
    facetValueService?: { findByFacetId: ReturnType<typeof vi.fn> };
    productCategoryFlagService?: { report: ReturnType<typeof vi.fn> };
    manufacturerService?: { ensureReference: ReturnType<typeof vi.fn> };
    productAncillaryDataService?: ReturnType<typeof makeProductAncillaryDataService>;
    taxCategoryAutoCreateService?: ReturnType<typeof makeTaxCategoryAutoCreateService>;
    unitLookupService?: ReturnType<typeof makeUnitLookupService>;
}): {
    handler: ProductStreamHandler;
    productService: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    productVariantService: {
        getVariantsByProductId: ReturnType<typeof vi.fn>;
        create: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        findOne: ReturnType<typeof vi.fn>;
    };
    productTaxCodeFlagService: { report: ReturnType<typeof vi.fn> };
    productCategoryFlagService: { report: ReturnType<typeof vi.fn> };
    manufacturerService: { ensureReference: ReturnType<typeof vi.fn> };
    productAncillaryDataService: ReturnType<typeof makeProductAncillaryDataService>;
    taxCategoryAutoCreateService: ReturnType<typeof makeTaxCategoryAutoCreateService>;
    unitLookupService: ReturnType<typeof makeUnitLookupService>;
} {
    const connection = overrides?.connection ?? makeConnection(undefined);
    const productService = overrides?.productService ?? {
        create: vi.fn().mockResolvedValue({ id: '10' }),
        update: vi.fn(),
    };
    const productVariantService = overrides?.productVariantService ?? {
        getVariantsByProductId: vi.fn(),
        create: vi.fn().mockResolvedValue([{ id: '20' }]),
        update: vi.fn(),
        findOne: vi.fn().mockResolvedValue(undefined),
    };
    const taxCategoryService =
        overrides?.taxCategoryService ?? makeTaxCategoryService([DEFAULT_TAX_CATEGORY]);
    const productTaxCodeFlagService =
        overrides?.productTaxCodeFlagService ?? makeProductTaxCodeFlagService();
    const { facetService, facetValueService } = overrides?.facetService
        ? { facetService: overrides.facetService, facetValueService: overrides.facetValueService! }
        : makeFacetServices(undefined);
    const productCategoryFlagService =
        overrides?.productCategoryFlagService ?? makeProductCategoryFlagService();
    const manufacturerService = overrides?.manufacturerService ?? makeManufacturerService();
    const productAncillaryDataService =
        overrides?.productAncillaryDataService ?? makeProductAncillaryDataService();
    const taxCategoryAutoCreateService =
        overrides?.taxCategoryAutoCreateService ?? makeTaxCategoryAutoCreateService();
    const unitLookupService = overrides?.unitLookupService ?? makeUnitLookupService();

    const handler = new ProductStreamHandler(
        connection as never,
        productService as never,
        productVariantService as never,
        taxCategoryService as never,
        productTaxCodeFlagService as never,
        facetService as never,
        facetValueService as never,
        productCategoryFlagService as never,
        manufacturerService as never,
        productAncillaryDataService as never,
        { ensureValues: vi.fn() } as never,
        taxCategoryAutoCreateService as never,
        unitLookupService as never,
    );
    return {
        handler,
        productService,
        productVariantService,
        productTaxCodeFlagService,
        productCategoryFlagService,
        manufacturerService,
        productAncillaryDataService,
        taxCategoryAutoCreateService,
        unitLookupService,
    };
}

describe('ProductStreamHandler', () => {
    const ctx = {} as RequestContext;

    it('skips when sku or name is missing', async () => {
        const { handler, productService } = makeHandler();

        await handler.apply(ctx, 'p-1', { sku: '', name: 'Widget' });

        expect(productService.create).not.toHaveBeenCalled();
        expect(productService.update).not.toHaveBeenCalled();
    });

    it('creates a new product and a default variant, reading isActive (not enabled)', async () => {
        const { handler, productService, productVariantService } = makeHandler();

        await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', isActive: false });

        expect(productService.create).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({
                enabled: false,
                customFields: { externalId: 'p-1', erpStorageUnitId: null, erpSourceFields: null },
            }),
        );
        expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
            expect.objectContaining({
                productId: '10',
                sku: 'SKU-1',
                taxCategoryId: 'tax-default',
            }),
        ]);
    });

    // proto3 JSON omits zero-value scalars, so isActive:false arrives as an absent key.
    // Absent must mean false (disabled); defaulting to true would enable deactivated items.
    it('treats isActive absent from the payload as disabled (proto3 omits the false zero-value)', async () => {
        const { handler, productService } = makeHandler();

        await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

        expect(productService.create).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({
                enabled: false,
                customFields: { externalId: 'p-1', erpStorageUnitId: null, erpSourceFields: null },
            }),
        );
    });

    it('on update, toggles the existing variant using isActive and does not read organizationId', async () => {
        const connection = makeConnection('existing-product-id');
        const productVariantService = {
            getVariantsByProductId: vi.fn().mockResolvedValue({ items: [{ id: 'variant-1' }] }),
            create: vi.fn(),
            update: vi.fn().mockResolvedValue([{}]),
            findOne: vi.fn().mockResolvedValue({ id: 'variant-1', facetValues: [] }),
        };
        const productService = { create: vi.fn(), update: vi.fn().mockResolvedValue({}) };
        const { handler } = makeHandler({ connection, productService, productVariantService });

        await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', isActive: true });

        expect(productService.update).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({ id: 'existing-product-id', enabled: true }),
        );
        expect(productVariantService.update).toHaveBeenCalledWith(ctx, [
            {
                id: 'variant-1',
                enabled: true,
                taxCategoryId: 'tax-default',
                customFields: {
                    defaultSalesUnitId: null,
                    weightUnitId: null,
                    unitRatioToBase: null,
                    unitName: null,
                    unitWeightKg: null,
                    unitVolumeM3: null,
                },
            },
        ]);
    });

    describe('manufacturerPartNumber / fullName', () => {
        interface UpdateDepsResult {
            connection: {
                getRepository: ReturnType<typeof vi.fn>;
                withTransaction: (c: unknown, work: (c: unknown) => unknown) => unknown;
            };
            productVariantService: {
                getVariantsByProductId: Mock;
                create: Mock;
                update: Mock;
                findOne: Mock;
            };
            productService: { create: Mock; update: Mock };
        }

        const updateDeps = (): UpdateDepsResult => {
            const connection = makeConnection('existing-product-id');
            const productVariantService = {
                getVariantsByProductId: vi.fn().mockResolvedValue({ items: [{ id: 'variant-1' }] }),
                create: vi.fn(),
                update: vi.fn().mockResolvedValue([{}]),
                findOne: vi.fn().mockResolvedValue({ id: 'variant-1', facetValues: [] }),
            };
            const productService = { create: vi.fn(), update: vi.fn().mockResolvedValue({}) };
            return { connection, productVariantService, productService };
        };

        it('stores both on create', async () => {
            const { handler, productService } = makeHandler();

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                manufacturerPartNumber: 'KT 100511',
                fullName: 'Widget, new model',
            });

            expect(productService.create).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({
                    customFields: {
                        externalId: 'p-1',
                        manufacturerPartNumber: 'KT 100511',
                        fullName: 'Widget, new model',
                        erpStorageUnitId: null,
                        erpSourceFields: null,
                    },
                }),
            );
        });

        it('on update, sends them when present', async () => {
            const deps = updateDeps();
            const { handler } = makeHandler(deps);

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                manufacturerPartNumber: 'KT 100511',
            });

            expect(deps.productService.update).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({
                    customFields: {
                        manufacturerPartNumber: 'KT 100511',
                        fullName: null,
                        erpStorageUnitId: null,
                        erpSourceFields: null,
                    },
                }),
            );
        });

        it('on update, clears the part number and full name when absent or empty; redelivery is identical', async () => {
            const deps = updateDeps();
            const { handler } = makeHandler(deps);
            const payload = { sku: 'SKU-1', name: 'Widget', manufacturerPartNumber: '' };

            await handler.apply(ctx, 'p-1', payload);
            await handler.apply(ctx, 'p-1', payload);

            for (const call of deps.productService.update.mock.calls) {
                expect(call[1].customFields).toEqual({
                    manufacturerPartNumber: null,
                    fullName: null,
                    erpStorageUnitId: null,
                    erpSourceFields: null,
                });
            }
        });
    });

    describe('erpCreatedAt (#298)', () => {
        const payload = {
            sku: 'SKU-1',
            name: 'Widget',
            sourceFields: { ДатаСоздания: { dateValue: '2013-09-12T02:25:10Z' } },
        };
        const created = new Date('2013-09-12T02:25:10Z');

        it('stores the ERP creation date on create', async () => {
            const { handler, productService } = makeHandler();

            await handler.apply(ctx, 'p-1', payload);

            expect(productService.create.mock.calls[0][1].customFields.erpCreatedAt).toEqual(
                created,
            );
        });

        it('on update, overwrites with the date and keeps the stored one when the event has none', async () => {
            const connection = makeConnection('existing-product-id');
            const productVariantService = {
                getVariantsByProductId: vi.fn().mockResolvedValue({ items: [{ id: 'variant-1' }] }),
                create: vi.fn(),
                update: vi.fn().mockResolvedValue([{}]),
                findOne: vi.fn().mockResolvedValue({ id: 'variant-1', facetValues: [] }),
            };
            const productService = { create: vi.fn(), update: vi.fn().mockResolvedValue({}) };
            const { handler } = makeHandler({ connection, productVariantService, productService });

            await handler.apply(ctx, 'p-1', payload);
            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            const fields = productService.update.mock.calls.map(c => c[1].customFields);
            expect(fields[0].erpCreatedAt).toEqual(created);
            expect(fields[1]).not.toHaveProperty('erpCreatedAt');
        });
    });

    // #144: stringified ids made TypeORM's many-to-many save INSERT a new variant (numeric IDs).
    it('on update, passes the variant and category facet value ids through as Vendure IDs', async () => {
        const productVariantService = {
            getVariantsByProductId: vi.fn().mockResolvedValue({ items: [{ id: 2 }] }),
            create: vi.fn(),
            update: vi.fn().mockResolvedValue([{}]),
            findOne: vi.fn().mockResolvedValue({
                id: 2,
                facetValues: [{ id: 129, facetId: 'facet-category' }],
            }),
        };
        const { facetService, facetValueService } = makeFacetServices([
            { id: 129, code: 'cat-guid' },
        ]);
        const { handler } = makeHandler({
            connection: makeConnection('existing-product-id'),
            productService: { create: vi.fn(), update: vi.fn().mockResolvedValue({}) },
            productVariantService,
            facetService,
            facetValueService,
        });

        await handler.apply(ctx, 'p-1', {
            sku: 'SKU-1',
            name: 'Widget',
            isActive: true,
            categoryId: 'cat-guid',
        });

        expect(productVariantService.update).toHaveBeenCalledWith(ctx, [
            expect.objectContaining({ id: 2, facetValueIds: [129] }),
        ]);
    });

    it('resolves a recognized VAT code to its matching TaxCategory, without a flag', async () => {
        const taxCategoryService = makeTaxCategoryService([
            DEFAULT_TAX_CATEGORY,
            { id: 'tax-nds10', isDefault: false, customFields: { erpVatCode: 'NDS10' } },
        ]);
        const { handler, productVariantService, productTaxCodeFlagService } = makeHandler({
            taxCategoryService,
        });

        await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', vatCode: 'НДС10' });

        expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
            expect.objectContaining({ taxCategoryId: 'tax-nds10' }),
        ]);
        expect(productTaxCodeFlagService.report).not.toHaveBeenCalled();
    });

    // #144: a fresh contour has #141's auto-created categories but none marked default.
    describe('with no default TaxCategory', () => {
        const NDS20 = { id: 'tax-nds20', isDefault: false, customFields: { erpVatCode: 'NDS20' } };

        it('still resolves an exactly mapped VAT code', async () => {
            const { handler, productVariantService } = makeHandler({
                taxCategoryService: makeTaxCategoryService([NDS20]),
            });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', vatCode: 'НДС20' });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({ sku: 'SKU-1', taxCategoryId: 'tax-nds20' }),
            ]);
        });

        it('uses the default ensured from defaultVatCode for an unset VAT code', async () => {
            const taxCategoryAutoCreateService = makeTaxCategoryAutoCreateService();
            taxCategoryAutoCreateService.ensureDefault.mockResolvedValue({ id: 'tax-nds20' });
            const { handler, productVariantService } = makeHandler({
                taxCategoryService: makeTaxCategoryService([NDS20]),
                taxCategoryAutoCreateService,
            });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({ taxCategoryId: 'tax-nds20' }),
            ]);
        });

        it('throws MissingDependencyError before creating anything when no default can be ensured', async () => {
            const { handler, productService, productVariantService } = makeHandler({
                taxCategoryService: makeTaxCategoryService([NDS20]),
            });

            await expect(
                handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' }),
            ).rejects.toBeInstanceOf(MissingDependencyError);
            expect(productService.create).not.toHaveBeenCalled();
            expect(productVariantService.create).not.toHaveBeenCalled();
        });
    });

    it('auto-creates a TaxCategory for a never-seen-before VAT code instead of flagging', async () => {
        const {
            handler,
            productVariantService,
            productTaxCodeFlagService,
            taxCategoryAutoCreateService,
        } = makeHandler();

        await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', vatCode: 'НДС999' });

        expect(taxCategoryAutoCreateService.findOrCreate).toHaveBeenCalledWith(
            ctx,
            'НДС999',
            'НДС999',
        );
        expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
            expect.objectContaining({ taxCategoryId: 'tax-auto-created' }),
        ]);
        expect(productTaxCodeFlagService.report).not.toHaveBeenCalled();
    });

    it('auto-creates a TaxCategory for a recognized code with no matching TaxCategory configured yet', async () => {
        const { handler, productVariantService, taxCategoryAutoCreateService } = makeHandler();

        await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', vatCode: 'НДС20' });

        expect(taxCategoryAutoCreateService.findOrCreate).toHaveBeenCalledWith(
            ctx,
            'NDS20',
            'НДС20',
        );
        expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
            expect.objectContaining({ taxCategoryId: 'tax-auto-created' }),
        ]);
    });

    // issue #116 — category_id resolution (Tier 1)
    describe('category resolution', () => {
        it('assigns the resolved category facet value to the new default VARIANT (not the product)', async () => {
            const { facetService, facetValueService } = makeFacetServices([
                { id: 'fv-cat-1', code: 'cat-1' },
            ]);
            const { handler, productService, productVariantService, productCategoryFlagService } =
                makeHandler({ facetService, facetValueService });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', categoryId: 'cat-1' });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({ facetValueIds: ['fv-cat-1'] }),
            ]);
            // Vendure's facet-value-filter Collection matches variant facet values, not the parent Product's.
            // So the product create call must never carry facetValueIds.
            expect(productService.create).toHaveBeenCalledWith(
                ctx,
                expect.not.objectContaining({ facetValueIds: expect.anything() }),
            );
            expect(productCategoryFlagService.report).not.toHaveBeenCalled();
        });

        it('creates the product without a category facet value and reports a flag when category_id is absent', async () => {
            const { handler, productVariantService, productCategoryFlagService } = makeHandler();

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.not.objectContaining({ facetValueIds: expect.anything() }),
            ]);
            expect(productCategoryFlagService.report).toHaveBeenCalledWith(
                ctx,
                'p-1',
                null,
                expect.objectContaining({ reason: 'absent' }),
            );
        });

        it('creates the product without a category facet value and reports a flag when the category has not synced yet', async () => {
            const { facetService, facetValueService } = makeFacetServices([]);
            const { handler, productVariantService, productCategoryFlagService } = makeHandler({
                facetService,
                facetValueService,
            });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                categoryId: 'cat-unknown',
            });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.not.objectContaining({ facetValueIds: expect.anything() }),
            ]);
            expect(productCategoryFlagService.report).toHaveBeenCalledWith(
                ctx,
                'p-1',
                'cat-unknown',
                expect.objectContaining({ reason: 'not-found' }),
            );
        });

        it('does not blow up when the category facet itself has never been created yet', async () => {
            const { facetService, facetValueService } = makeFacetServices(undefined);
            const { handler, productVariantService } = makeHandler({
                facetService,
                facetValueService,
            });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', categoryId: 'cat-1' });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.not.objectContaining({ facetValueIds: expect.anything() }),
            ]);
        });

        it("on update, replaces only the category facet-value slot, keeping the variant's other facet values", async () => {
            const connection = makeConnection('existing-product-id');
            const productVariantService = {
                getVariantsByProductId: vi.fn().mockResolvedValue({ items: [{ id: 'variant-1' }] }),
                create: vi.fn(),
                update: vi.fn().mockResolvedValue([{}]),
                findOne: vi.fn().mockResolvedValue({
                    id: 'variant-1',
                    facetValues: [
                        { id: 'fv-old-category', facetId: 'facet-category' },
                        { id: 'fv-unrelated', facetId: 'facet-other' },
                    ],
                }),
            };
            const productService = { create: vi.fn(), update: vi.fn().mockResolvedValue({}) };
            const { facetService, facetValueService } = makeFacetServices([
                { id: 'fv-new-category', code: 'cat-2' },
            ]);
            const { handler } = makeHandler({
                connection,
                productService,
                productVariantService,
                facetService,
                facetValueService,
            });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget', categoryId: 'cat-2' });

            expect(productVariantService.update).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    id: 'variant-1',
                    facetValueIds: ['fv-unrelated', 'fv-new-category'],
                }),
            ]);
        });
    });

    // issue #116 Tier 2 — Manufacturer entity/relation
    describe('manufacturer', () => {
        it('references the Manufacturer by GUID (no name, no facet) and assigns manufacturerId on create', async () => {
            const manufacturerService = makeManufacturerService();
            const { handler, productService } = makeHandler({ manufacturerService });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                manufacturer: 'guid-acme',
            });

            expect(manufacturerService.ensureReference).toHaveBeenCalledWith(ctx, 'guid-acme');
            expect(productService.create).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({
                    customFields: expect.objectContaining({ manufacturerId: 'manufacturer-1' }),
                }),
            );
        });

        it('never resolves/assigns a manufacturer when the field is absent', async () => {
            const manufacturerService = makeManufacturerService();
            const { handler, productService } = makeHandler({ manufacturerService });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(manufacturerService.ensureReference).not.toHaveBeenCalled();
            expect(productService.create).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({
                    customFields: {
                        externalId: 'p-1',
                        erpStorageUnitId: null,
                        erpSourceFields: null,
                    },
                }),
            );
        });

        it('on update, omits manufacturerId entirely (never clears the relation) when absent from this event', async () => {
            const connection = makeConnection('existing-product-id');
            const productVariantService = {
                getVariantsByProductId: vi.fn().mockResolvedValue({ items: [{ id: 'variant-1' }] }),
                create: vi.fn(),
                update: vi.fn().mockResolvedValue([{}]),
                findOne: vi.fn().mockResolvedValue({ id: 'variant-1', facetValues: [] }),
            };
            const productService = { create: vi.fn(), update: vi.fn().mockResolvedValue({}) };
            const { handler } = makeHandler({ connection, productService, productVariantService });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(productService.update).toHaveBeenCalledWith(
                ctx,
                expect.not.objectContaining({
                    customFields: expect.objectContaining({ manufacturerId: expect.anything() }),
                }),
            );
        });
    });

    // issue #116 Tier 2 — ancillary child data (barcodes, characteristics, manufacturer codes)
    describe('ancillary data replace-all', () => {
        it('replaces barcodes on the resolved variant, characteristics/manufacturerCodes on the product', async () => {
            const productAncillaryDataService = makeProductAncillaryDataService();
            const { handler } = makeHandler({ productAncillaryDataService });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                barcodes: ['4600000000000'],
                specifications: { Диаметр: { raw: '15', normalized: ['15'] } },
                manufacturerCodes: [{ lineNumber: 2, code: 'OEM-1', manufacturerId: 'guid-other' }],
            });

            expect(productAncillaryDataService.replaceBarcodes).toHaveBeenCalledWith(ctx, '20', [
                '4600000000000',
            ]);
            expect(productAncillaryDataService.replaceCharacteristics).toHaveBeenCalledWith(
                ctx,
                '10',
                [
                    expect.objectContaining({
                        group: 'specification',
                        key: 'Диаметр',
                        rawValue: '15',
                    }),
                ],
            );
            expect(productAncillaryDataService.replaceManufacturerCodes).toHaveBeenCalledWith(
                ctx,
                '10',
                [{ lineNumber: 2, code: 'OEM-1', manufacturer: 'guid-other' }],
            );
        });

        it('replaces with empty arrays (clearing stale rows) when the payload carries none', async () => {
            const productAncillaryDataService = makeProductAncillaryDataService();
            const { handler } = makeHandler({ productAncillaryDataService });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(productAncillaryDataService.replaceBarcodes).toHaveBeenCalledWith(ctx, '20', []);
            expect(productAncillaryDataService.replaceCharacteristics).toHaveBeenCalledWith(
                ctx,
                '10',
                [],
            );
            expect(productAncillaryDataService.replaceManufacturerCodes).toHaveBeenCalledWith(
                ctx,
                '10',
                [],
            );
        });
    });

    // Loading every category FacetValue per apply() dominated resync cost, so it is cached briefly.
    // Staleness is bounded by CATEGORY_FACET_CACHE_TTL_MS; new categories appear after it expires.
    describe('category facet caching', () => {
        it('reuses the cached category facet across apply() calls within the TTL', async () => {
            const { facetService, facetValueService } = makeFacetServices([
                { id: 'fv-1', code: 'cat-1' },
            ]);
            const { handler } = makeHandler({ facetService, facetValueService });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget 1',
                categoryId: 'cat-1',
            });
            await handler.apply(ctx, 'p-2', {
                sku: 'SKU-2',
                name: 'Widget 2',
                categoryId: 'cat-1',
            });

            expect(facetService.findByCode).toHaveBeenCalledTimes(1);
            expect(facetValueService.findByFacetId).toHaveBeenCalledTimes(1);
        });

        it('refreshes the category facet once the cache TTL has elapsed', async () => {
            vi.useFakeTimers();
            try {
                const { facetService, facetValueService } = makeFacetServices([
                    { id: 'fv-1', code: 'cat-1' },
                ]);
                const { handler } = makeHandler({ facetService, facetValueService });

                await handler.apply(ctx, 'p-1', {
                    sku: 'SKU-1',
                    name: 'Widget 1',
                    categoryId: 'cat-1',
                });
                vi.advanceTimersByTime(6_000);
                await handler.apply(ctx, 'p-2', {
                    sku: 'SKU-2',
                    name: 'Widget 2',
                    categoryId: 'cat-1',
                });

                expect(facetService.findByCode).toHaveBeenCalledTimes(2);
            } finally {
                vi.useRealTimers();
            }
        });

        // A cache miss for a real category can mean it synced after the cache filled.
        // Force one re-read on miss before flagging, instead of waiting out the TTL.
        it('forces a fresh read on a cache miss for a real category id, resolving it without waiting for TTL', async () => {
            const facetService = {
                findByCode: vi.fn().mockResolvedValue({ id: 'facet-category' }),
            };
            const facetValueService = {
                findByFacetId: vi
                    .fn()
                    .mockResolvedValueOnce([])
                    .mockResolvedValueOnce([
                        { id: 'fv-1', code: 'cat-1', facetId: 'facet-category' },
                    ]),
            };
            const productCategoryFlagService = makeProductCategoryFlagService();
            const { handler } = makeHandler({
                facetService,
                facetValueService,
                productCategoryFlagService,
            });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget 1',
                categoryId: 'cat-1',
            });

            expect(facetValueService.findByFacetId).toHaveBeenCalledTimes(2);
            expect(productCategoryFlagService.report).not.toHaveBeenCalled();
        });
    });

    // Issue #103: unitRatioToBase/unitWeightKg/unitVolumeM3 resolution from
    // ProductChanged.defaultSalesUnitId via UnitLookupService.
    describe('unit fields (issue #103)', () => {
        it('leaves unit fields null when defaultSalesUnitId is unset (base/piece unit)', async () => {
            const { handler, productVariantService, unitLookupService } = makeHandler();

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(unitLookupService.findByEntityId).not.toHaveBeenCalled();
            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: {
                        defaultSalesUnitId: null,
                        weightUnitId: null,
                        unitRatioToBase: null,
                        unitName: null,
                        unitWeightKg: null,
                        unitVolumeM3: null,
                    },
                }),
            ]);
        });

        it('takes weight and volume from a base stock unit when no default sales unit is set (#427)', async () => {
            const unitLookupService = {
                findByEntityId: vi.fn().mockResolvedValue({
                    ratioToBase: 1,
                    name: 'pcs',
                    weightKg: 0.4,
                    volumeM3: 0.002,
                }),
            };
            const { handler, productVariantService } = makeHandler({ unitLookupService });

            await handler.apply(ctx, 'p-1', { sku: 'S', name: 'W', storageUnitId: 'unit-pcs' });

            expect(lockKeys).toContain('unit:unit-pcs');
            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: {
                        defaultSalesUnitId: null,
                        weightUnitId: 'unit-pcs',
                        unitRatioToBase: 1,
                        unitName: null,
                        unitWeightKg: 0.4,
                        unitVolumeM3: 0.002,
                    },
                }),
            ]);
        });

        it('does not turn a non-base stock unit into variant unit fields', async () => {
            const unitLookupService = {
                findByEntityId: vi
                    .fn()
                    .mockResolvedValue({ ratioToBase: 6, name: 'Box', weightKg: 3, volumeM3: 1 }),
            };
            const { handler, productVariantService } = makeHandler({ unitLookupService });

            await handler.apply(ctx, 'p-1', { sku: 'S', name: 'W', storageUnitId: 'unit-box' });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: expect.objectContaining({
                        weightUnitId: 'unit-box',
                        unitRatioToBase: null,
                        unitWeightKg: null,
                    }),
                }),
            ]);
        });

        it('treats the ERP empty reference as an unset unit instead of retrying forever', async () => {
            const { handler, unitLookupService } = makeHandler();

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                defaultSalesUnitId: '00000000-0000-0000-0000-000000000000',
            });

            expect(unitLookupService.findByEntityId).not.toHaveBeenCalled();
        });

        it('populates unit fields from the resolved UnitRecord when defaultSalesUnitId is set', async () => {
            const unitLookupService = {
                findByEntityId: vi.fn().mockResolvedValue({
                    ratioToBase: 12,
                    name: 'Box',
                    weightKg: 5.5,
                    volumeM3: 3.2,
                }),
            };
            const { handler, productVariantService } = makeHandler({ unitLookupService });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                defaultSalesUnitId: 'unit-box',
            });

            expect(unitLookupService.findByEntityId).toHaveBeenCalledWith(ctx, 'unit-box');
            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: {
                        defaultSalesUnitId: 'unit-box',
                        weightUnitId: null,
                        unitRatioToBase: 12,
                        unitName: 'Box',
                        unitWeightKg: 5.5,
                        unitVolumeM3: 3.2,
                    },
                }),
            ]);
        });

        // Soft link: the product must not wait for its unit; UnitStreamHandler fills the fields later.
        it('saves the product with the unit id and null unit fields when the unit is not received yet', async () => {
            const unitLookupService = { findByEntityId: vi.fn().mockResolvedValue(null) };
            const { handler, productVariantService } = makeHandler({ unitLookupService });

            const outcome = await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                defaultSalesUnitId: 'unit-not-yet-synced',
            });

            expect(productVariantService.create).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: {
                        defaultSalesUnitId: 'unit-not-yet-synced',
                        weightUnitId: null,
                        unitRatioToBase: null,
                        unitName: null,
                        unitWeightKg: null,
                        unitVolumeM3: null,
                    },
                }),
            ]);
            expect(lockKeys).toContain('unit:unit-not-yet-synced');
            expect(outcome).toEqual({
                kind: 'noop',
                reason: expect.stringContaining('unit unit-not-yet-synced not received yet'),
            });
        });

        it('re-resolves unit fields on update, same as create', async () => {
            const connection = makeConnection('existing-product-1');
            const unitLookupService = {
                findByEntityId: vi.fn().mockResolvedValue({
                    ratioToBase: 6,
                    name: 'Box',
                    weightKg: null,
                    volumeM3: null,
                }),
            };
            const productVariantService = {
                getVariantsByProductId: vi
                    .fn()
                    .mockResolvedValue({ items: [{ id: 'variant-1', facetValues: [] }] }),
                create: vi.fn(),
                update: vi.fn(),
                findOne: vi.fn().mockResolvedValue({ facetValues: [] }),
            };
            const { handler } = makeHandler({
                connection,
                productVariantService,
                unitLookupService,
            });

            await handler.apply(ctx, 'p-1', {
                sku: 'SKU-1',
                name: 'Widget',
                defaultSalesUnitId: 'unit-box',
            });

            expect(productVariantService.update).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: {
                        defaultSalesUnitId: 'unit-box',
                        weightUnitId: null,
                        unitRatioToBase: 6,
                        unitName: 'Box',
                        unitWeightKg: null,
                        unitVolumeM3: null,
                    },
                }),
            ]);
        });

        it('leaves no stale unit fields when a later event has no unit', async () => {
            const connection = makeConnection('existing-product-1');
            const productVariantService = {
                getVariantsByProductId: vi
                    .fn()
                    .mockResolvedValue({ items: [{ id: 'variant-1', facetValues: [] }] }),
                create: vi.fn(),
                update: vi.fn(),
                findOne: vi.fn().mockResolvedValue({ facetValues: [] }),
            };
            const { handler } = makeHandler({ connection, productVariantService });

            await handler.apply(ctx, 'p-1', { sku: 'SKU-1', name: 'Widget' });

            expect(productVariantService.update).toHaveBeenCalledWith(ctx, [
                expect.objectContaining({
                    customFields: {
                        defaultSalesUnitId: null,
                        weightUnitId: null,
                        unitRatioToBase: null,
                        unitName: null,
                        unitWeightKg: null,
                        unitVolumeM3: null,
                    },
                }),
            ]);
        });
    });
});
