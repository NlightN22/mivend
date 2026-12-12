import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ProformaInvoice } from '@mivend/plugin-acquiring';
import {
    createMemoryObjectStore,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { Document } from '../../entities/document.entity';
import { OrganizationRequisites } from '../../entities/organization-requisites.entity';
import { DocumentsService } from '../../documents.service';
import { DocumentPdfStorageService } from '../../pdf/document-pdf-storage.service';
import { PdfGeneratorService } from '../../pdf/pdf-generator.service';
import { ProformaInvoiceHtmlBuilder } from '../../pdf/proforma-invoice-html.builder';
import { ProformaInvoicePrintFormsResolver } from '../../documents.resolver';
import { ProformaDocumentLoaders } from '../../proforma-document-loaders.service';
import { ProformaPrintFormsService } from '../../proforma-print-forms.service';

@Entity('document')
class TestDocument {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar' }) type!: string;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar', nullable: true }) proformaInvoiceId!: string | null;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'varchar', default: 'pending' }) status!: string;
    @Column({ type: 'varchar', default: 'generated' }) source!: string;
    @Column({ type: 'simple-json', nullable: true }) metadata!: unknown;
}

@Entity('proforma_invoice')
class TestProforma {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'int' }) organizationId!: number;
    @Column({ type: 'int' }) amount!: number;
    @Column({ type: 'varchar' }) currencyCode!: string;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'jsonb' }) lines!: unknown[];
    @Column({ type: 'int', default: 1 }) version!: number;
    @Column({ type: 'timestamptz' }) issuedAt!: Date;
    @Column({ type: 'timestamptz' }) dueDate!: Date;
    @Column({ type: 'varchar', default: 'order-placed' }) kind!: string;
    @Column({ type: 'varchar', nullable: true }) salesInvoiceNumber!: string | null;
    @Column({ type: 'varchar', nullable: true }) contractName!: string | null;
}

@Entity('organization_requisites')
class TestRequisites {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar' }) legalName!: string;
    @Column({ type: 'varchar' }) inn!: string;
    @Column({ type: 'varchar' }) bankName!: string;
    @Column({ type: 'varchar' }) bankBik!: string;
    @Column({ type: 'varchar' }) bankAccount!: string;
}

@Entity('product_variant')
class TestVariant {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) customFieldsUnitname!: string | null;
}

const { schema, extra } = testSchemaOptions('print_forms');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let store: ReturnType<typeof createMemoryObjectStore>;
let storage: DocumentPdfStorageService;
let generator: PdfGeneratorService;
let printForms: ProformaPrintFormsService;
let resolver: ProformaInvoicePrintFormsResolver;

const REPOS = new Map<unknown, unknown>();

async function seed(
    status: string,
): Promise<{ proformaId: number; documentId: number; uuid: string }> {
    const proforma = await dataSource.getRepository(TestProforma).save({
        number: `100-${Math.random().toString().slice(2, 8)}`,
        organizationId: 1,
        amount: 20000,
        currencyCode: 'RUB',
        status,
        issuedAt: new Date('2026-10-12T10:00:00Z'),
        dueDate: new Date('2026-10-15T10:00:00Z'),
        lines: [
            {
                variantId: 1,
                sku: 'SKU-1',
                name: 'Item',
                quantity: 2,
                unitPriceWithTax: 10000,
                linePriceWithTax: 20000,
                discounts: [],
                taxRate: 20,
                taxCategoryName: 'VAT20',
                taxAmount: 3333,
            },
        ],
    });
    const document = await dataSource.getRepository(TestDocument).save({
        type: 'proforma-invoice',
        counterpartyId: '1',
        proformaInvoiceId: String(proforma.id),
        number: proforma.number,
    });
    return { proformaId: proforma.id, documentId: document.id, uuid: document.uuid };
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestDocument, TestProforma, TestRequisites, TestVariant],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.getRepository(TestRequisites).save({
        erpId: 'org-1',
        legalName: 'Example Supplier LLC',
        inn: '0000000000',
        bankName: 'Example Bank',
        bankBik: '000000000',
        bankAccount: '00000000000000000000',
    });
    await dataSource.getRepository(TestVariant).save({ customFieldsUnitname: 'pcs' });
    REPOS.set(Document, TestDocument);
    REPOS.set(ProformaInvoice, TestProforma);
    REPOS.set(OrganizationRequisites, TestRequisites);
    REPOS.set('product_variant', TestVariant);
    const connection = {
        getRepository: (_c: unknown, entity: unknown) => {
            const mapped = REPOS.get(entity);
            if (mapped) return dataSource.getRepository(mapped as never);
            return { findOne: async () => null };
        },
    } as unknown as TransactionalConnection;
    const documentsService = new DocumentsService(connection, {} as never);
    const proformaInvoiceService = {
        findOne: (c: RequestContext, id: number) =>
            connection.getRepository(c, ProformaInvoice).findOne({ where: { id } }),
    };
    const builder = new ProformaInvoiceHtmlBuilder(
        connection,
        documentsService,
        proformaInvoiceService as never,
        { findRules: async () => [] } as never,
    );
    store = createMemoryObjectStore();
    storage = new DocumentPdfStorageService(store);
    generator = new PdfGeneratorService(
        {} as never,
        { create: async () => ctx } as never,
        {} as never,
        {} as never,
        documentsService,
        { renderPdf: async (html: string) => Buffer.from(html) } as never,
        { missedNote: async () => false } as never,
        builder,
        storage,
    );
    printForms = new ProformaPrintFormsService(proformaInvoiceService as never);
    resolver = new ProformaInvoicePrintFormsResolver(new ProformaDocumentLoaders(connection));
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    for (const key of store.keys()) await store.delete(key);
});

describe('print forms (integration, real Postgres)', () => {
    it('renders and stores the invoice and the offer next to each other for an issued proforma', async () => {
        const { documentId, uuid } = await seed('issued');
        await generator.generate(ctx, documentId);
        expect(store.keys().sort()).toEqual([
            `document-pdfs/${uuid}.offer.pdf`,
            `document-pdfs/${uuid}.pdf`,
        ]);
        expect((await storage.read(uuid, 'offer'))?.toString()).toContain(
            'Коммерческое предложение №',
        );
        expect((await storage.read(uuid))?.toString()).toContain('Счет на оплату №');
        const row = await dataSource
            .getRepository(TestDocument)
            .findOneByOrFail({ id: documentId });
        expect(row.status).toBe('ready');
    });

    it('stores the offer with the neutral note for a superseded version', async () => {
        const { documentId, uuid } = await seed('superseded');
        await generator.generate(ctx, documentId);
        expect((await storage.read(uuid, 'offer'))?.toString()).toContain(
            'Есть более новая версия',
        );
    });

    it('renders no offer for a withdrawn or cancelled proforma, only the invoice', async () => {
        const { documentId, uuid } = await seed('cancelled');
        await generator.generate(ctx, documentId);
        expect(store.keys()).toEqual([`document-pdfs/${uuid}.pdf`]);
    });

    it('generateForm adds only the offer and leaves the document status untouched', async () => {
        const { documentId, uuid } = await seed('issued');
        await dataSource.getRepository(TestDocument).update(documentId, { status: 'ready' });
        await storage.write(uuid, Buffer.from('old-invoice'));
        await generator.generateForm(documentId, 'offer');
        expect((await storage.read(uuid))?.toString()).toBe('old-invoice');
        expect(await storage.read(uuid, 'offer')).not.toBeNull();
        const row = await dataSource
            .getRepository(TestDocument)
            .findOneByOrFail({ id: documentId });
        expect(row.status).toBe('ready');
    });

    it('generateForm for a cancelled proforma writes nothing', async () => {
        const { documentId } = await seed('cancelled');
        await generator.generateForm(documentId, 'offer');
        expect(store.keys()).toEqual([]);
    });

    it('availability follows the stored status, refusing the offer when withdrawn or cancelled', async () => {
        const open = await seed('issued');
        const superseded = await seed('superseded');
        const cancelled = await seed('cancelled');
        const load = (id: number): Promise<Document> =>
            dataSource
                .getRepository(TestDocument)
                .findOneByOrFail({ id }) as unknown as Promise<Document>;
        const can = async (id: number): Promise<boolean> =>
            printForms.isAvailable(ctx, await load(id), 'offer');
        expect(await can(open.documentId)).toBe(true);
        expect(await can(superseded.documentId)).toBe(true);
        expect(await can(cancelled.documentId)).toBe(false);
        expect(await printForms.isAvailable(ctx, await load(open.documentId), 'letter')).toBe(
            false,
        );
    });

    it('lists the forms the server offers: no offer for a cancelled proforma, no url until ready', async () => {
        const open = await seed('issued');
        const cancelled = await seed('cancelled');
        const list = (p: { proformaId: number }, status: string): Promise<unknown> =>
            resolver.printForms({} as RequestContext, { id: p.proformaId, status } as never);
        expect(await list(open, 'issued')).toEqual([
            { code: 'invoice', pdfUrl: null },
            { code: 'offer', pdfUrl: null },
        ]);
        await dataSource.getRepository(TestDocument).update(open.documentId, { status: 'ready' });
        expect(await list(open, 'issued')).toEqual([
            { code: 'invoice', pdfUrl: `/document-pdf/${open.uuid}` },
            { code: 'offer', pdfUrl: `/document-pdf/${open.uuid}?form=offer` },
        ]);
        expect(await list(cancelled, 'cancelled')).toEqual([{ code: 'invoice', pdfUrl: null }]);
    });
});
