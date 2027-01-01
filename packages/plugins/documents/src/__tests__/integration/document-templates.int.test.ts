import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    createObjectStore,
    createTestConnection,
    createTestObjectBucket,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    type ObjectStore,
    type TestObjectBucket,
} from 'shared';
import {
    RebateAgreement,
    RebateAgreementDocument,
    RebateAgreementDocumentService,
    RebateDocumentRenderPort,
    RebateDocumentStorageService,
} from '@mivend/plugin-rebate';

import { DocumentTemplate } from '../../entities/document-template.entity';
import { DocumentTemplatePdfService } from '../../templates/document-template-pdf.service';
import { DocumentTemplateService } from '../../templates/document-template.service';
import { DocumentTemplateStorageService } from '../../templates/document-template-storage.service';

// Real Postgres and the dev object store; only the PDF browser is faked.
const { schema, extra } = testSchemaOptions('document_templates');
const KIND = 'rebate-agreement-supplement';
const SAMPLE = readFileSync(join(__dirname, '../fixtures/supplement-sample.html'), 'utf8');
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PARTNER = '11111111-1111-4111-8111-111111111111';
const ctx = { activeUserId: 7, userHasPermissions: () => true } as unknown as RequestContext;

PrimaryGeneratedColumn()(DocumentTemplate.prototype, 'id');
PrimaryGeneratedColumn()(RebateAgreement.prototype, 'id');
PrimaryGeneratedColumn()(RebateAgreementDocument.prototype, 'id');

let db: DataSource;
let bucket: TestObjectBucket;
let store: ObjectStore;
let templates: DocumentTemplateService;
let prints: RebateAgreementDocumentService;
const rendered: string[] = [];
const upload = (html: string, filename = 'body.html'): Promise<DocumentTemplate> =>
    templates.upload(
        ctx,
        KIND,
        Promise.resolve({
            filename,
            createReadStream: async function* () {
                yield Buffer.from(html);
            },
        }),
    );
const approveUploaded = async (html: string): Promise<DocumentTemplate> => {
    const row = await upload(html);
    return templates.approve(ctx, KIND, row.bodySha256);
};
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: { extensions?: { code?: string; names?: string[] } }) =>
            `${e.extensions?.code}${e.extensions?.names ? `:${e.extensions.names.join(',')}` : ''}`,
    );
const files = async (prefix: string): Promise<string[]> => store.list(prefix);

beforeAll(async () => {
    bucket = await createTestObjectBucket(`mivend-it-${process.pid}-${Date.now()}`);
    store = createObjectStore(bucket.env);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [DocumentTemplate, RebateAgreement, RebateAgreementDocument],
        synchronize: true,
    });
    await db.initialize();
    for (const sql of [
        `CREATE TABLE "user" (id serial primary key, identifier varchar)`,
        `CREATE TABLE administrator (id serial primary key, "userId" int, "firstName" varchar, "lastName" varchar)`,
        `CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`,
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
        `CREATE TABLE counterparty (id serial primary key, inn varchar)`,
        `CREATE TABLE organization_requisites (id serial primary key, "isActive" boolean, "legalName" varchar, inn varchar, "legalAddress" varchar, "bankName" varchar, "bankAccount" varchar, "bankBik" varchar, "correspondentAccount" varchar)`,
        `INSERT INTO "user" (id, identifier) VALUES (7, 'admin@example.test')`,
        `INSERT INTO administrator ("userId", "firstName", "lastName") VALUES (7, 'Alex', 'Reviewer')`,
        `INSERT INTO partner (id, uuid, name) VALUES (1, '${PARTNER}', 'Example Partner')`,
        `INSERT INTO counterparty (id, inn) VALUES (1, '1111111111')`,
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 1, '2020-01-01')`,
        `INSERT INTO organization_requisites ("isActive", "legalName", inn, "legalAddress") VALUES (true, 'Example Seller', '0000000000', 'Example Street 1')`,
    ])
        await db.query(sql);
    const connection = createTestConnection(db);
    templates = new DocumentTemplateService(connection, new DocumentTemplateStorageService(store));
    const browser = {
        renderUntrustedPdf: vi.fn(async (html: string) => {
            rendered.push(html);
            return Buffer.from(`%PDF-1.4 ${rendered.length}`);
        }),
    };
    const pdf = new DocumentTemplatePdfService(templates, browser as never);
    const port = new RebateDocumentRenderPort();
    port.register({
        renderIssued: (c, kind, values, identity) =>
            pdf.renderIssued(c, kind, values, 'ru', identity),
    });
    prints = new RebateAgreementDocumentService(
        connection,
        { assertAgreement: async () => undefined } as never,
        port,
        new RebateDocumentStorageService(store),
        { next: async () => '1000000001' } as never,
        {} as never,
    );
});

beforeEach(async () => {
    rendered.length = 0;
    for (const t of ['rebate_agreement_document', 'document_template', 'rebate_agreement'])
        await db.query(`DELETE FROM ${t}`);
    for (const k of await store.list('')) await store.delete(k);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, version, "partnerUuid", currency, status, "templateUuid", "templateVersion", "periodFrom", "periodTo", "settlementInterval", metric, scale)
         VALUES ('${AGREEMENT}', '1001', 1, '${PARTNER}', 'EUR', 'draft', '${PARTNER}', 1, '2027-01-01', '2027-12-31', 'quarter', 'turnover', '[{"threshold":100000,"ratePercent":2}]')`,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
    await bucket.remove();
});

describe('template upload and approval', () => {
    it('keeps the body in the private files bucket only and records the uploader', async () => {
        const row = await upload(SAMPLE);
        expect(row).toMatchObject({
            approved: false,
            uploadedByName: 'Alex Reviewer',
            approvedByName: null,
        });
        expect(await files('document-templates/')).toEqual([row.fileKey]);
        expect(row.fileKey).toMatch(/^document-templates\/[0-9a-f-]{36}\.html$/);
        expect((await templates.body(ctx, KIND)).html).toBe(SAMPLE);
    });

    it('replaces the body of the kind, resets the approval and removes the old file', async () => {
        const first = await approveUploaded(SAMPLE);
        const second = await upload(`${SAMPLE}<!-- v2 -->`);
        expect(second.uuid).toBe(first.uuid);
        expect(second).toMatchObject({ approved: false, approvedByName: null, approvedAt: null });
        expect(await files('document-templates/')).toEqual([second.fileKey]);
        expect(await db.query(`SELECT count(*)::int AS n FROM document_template`)).toEqual([
            { n: 1 },
        ]);
    });

    it('approves with the approver name, idempotently, and pins the body that was read', async () => {
        const row = await upload(SAMPLE);
        expect(await code(templates.approve(ctx, KIND, 'f'.repeat(64)))).toBe(
            'TEMPLATE_CHANGED:rebate-agreement-supplement',
        );
        expect(await code(templates.approve(ctx, KIND, ''))).toBe('TEMPLATE_HASH_REQUIRED');
        const done = await templates.approve(ctx, KIND, row.bodySha256);
        expect(done).toMatchObject({ approved: true, approvedByName: 'Alex Reviewer' });
        const again = await templates.approve(ctx, KIND, row.bodySha256);
        expect(again.approvedAt).toEqual(done.approvedAt);
    });

    it('refuses a bad body without touching the stored one or leaving a file', async () => {
        const good = await upload(SAMPLE);
        expect(await code(upload('<p>{{nope}}</p>'))).toBe('TEMPLATE_UNKNOWN_PLACEHOLDER:nope');
        expect(await code(upload('<script>1</script>'))).toBe('TEMPLATE_FORBIDDEN_MARKUP');
        expect(await files('document-templates/')).toEqual([good.fileKey]);
    });

    it('serializes an upload racing an approval: an approved row never carries an unapproved body', async () => {
        const first = await upload(SAMPLE);
        const [, second] = await Promise.all([
            templates.approve(ctx, KIND, first.bodySha256).catch(() => null),
            upload(`${SAMPLE}<!-- v2 -->`),
        ]);
        const [row] = await db.query(`SELECT approved, "bodySha256" FROM document_template`);
        if (row.approved) expect(row.bodySha256).toBe(first.bodySha256);
        else expect(row.bodySha256).toBe(second.bodySha256);
    });
});

describe('printing the supplement', () => {
    it('prints the default body without a template, and is refused while an uploaded template is unapproved', async () => {
        expect(await code(prints.printSupplement(ctx, AGREEMENT))).toBe('ok');
        expect(rendered).toHaveLength(1);
        expect(await db.query(`SELECT "bodySource" FROM rebate_agreement_document`)).toEqual([
            { bodySource: 'default' },
        ]);
        await upload(SAMPLE);
        expect(await code(prints.printSupplement(ctx, AGREEMENT))).toBe(
            'TEMPLATE_NOT_APPROVED:rebate-agreement-supplement',
        );
        expect(rendered).toHaveLength(1);
        expect(await db.query(`SELECT 1 FROM rebate_agreement_document`)).toHaveLength(1);
    });

    it('is refused with the names of values it cannot fill and keeps nothing', async () => {
        await approveUploaded(`${SAMPLE}<p>{{organizationBankName}}</p>`);
        expect(await code(prints.printSupplement(ctx, AGREEMENT))).toBe(
            'TEMPLATE_VALUE_MISSING:organizationBankName',
        );
        expect(await files('rebate-agreement-documents/')).toEqual([]);
        expect(await db.query(`SELECT 1 FROM rebate_agreement_document`)).toEqual([]);
    });

    it('keeps the issued PDF and never re-renders it with a newer template', async () => {
        await approveUploaded(SAMPLE);
        const first = await prints.printSupplement(ctx, AGREEMENT);
        expect(rendered[0]).toContain('Supplement No. 1001');
        expect(rendered[0]).toContain('<tr><td>1000.00</td><td>2</td></tr>');
        expect(rendered[0]).toContain('Example Partner');
        expect(first).toMatchObject({
            agreementUuid: AGREEMENT,
            issuedByName: 'Alex Reviewer',
            organizationName: 'Example Seller',
        });
        expect((await prints.list(ctx, AGREEMENT))[0].organizationName).toBe('Example Seller');
        expect(await files('rebate-agreement-documents/')).toEqual([first.fileKey]);

        await approveUploaded(SAMPLE.replace('Supplement No.', 'Changed No.'));
        const second = await prints.printSupplement(ctx, AGREEMENT);
        expect(rendered).toHaveLength(2);
        expect(rendered[1]).toContain('Changed No. 1001');

        const listed = await prints.list(ctx, AGREEMENT);
        expect(listed.map(d => d.uuid)).toEqual([second.uuid, first.uuid]);
        expect(await prints.list(ctx, AGREEMENT)).toEqual(listed);
        expect(rendered).toHaveLength(2);
        const stored = await prints.readForDownload(
            { ...ctx, userHasPermissions: () => true } as never,
            first.uuid,
        );
        expect(stored?.data.toString()).toBe('%PDF-1.4 1');
    });

    it('answers a download without the read right as missing', async () => {
        await approveUploaded(SAMPLE);
        const doc = await prints.printSupplement(ctx, AGREEMENT);
        expect(
            await prints.readForDownload(
                { ...ctx, userHasPermissions: () => false } as never,
                doc.uuid,
            ),
        ).toBeNull();
        expect(
            await prints.readForDownload(
                { ...ctx, userHasPermissions: () => true } as never,
                'not-a-uuid',
            ),
        ).toBeNull();
    });
});
