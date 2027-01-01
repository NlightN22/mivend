import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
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
import { REBATE_ACCRUAL_REPORT_KIND } from '@mivend/plugin-rebate';

import { DocumentTemplate } from '../../entities/document-template.entity';
import { DocumentTemplatePdfService } from '../../templates/document-template-pdf.service';
import { defaultBody } from '../../templates/default-bodies';
import { DocumentTemplateService } from '../../templates/document-template.service';
import { DocumentTemplateStorageService } from '../../templates/document-template-storage.service';
import type { TemplateLanguage } from '../../templates/template-language';

// Real Postgres and the dev object store; only the PDF browser is faked.
const { schema, extra } = testSchemaOptions('document_template_languages');
const KIND = REBATE_ACCRUAL_REPORT_KIND;
const ctx = { activeUserId: 7, userHasPermissions: () => true } as unknown as RequestContext;
const body = (text: string): string => `<p>${text} {{documentNumber}}</p>`;

PrimaryGeneratedColumn()(DocumentTemplate.prototype, 'id');

let db: DataSource;
let bucket: TestObjectBucket;
let store: ObjectStore;
let templates: DocumentTemplateService;
let pdf: DocumentTemplatePdfService;
const rendered: string[] = [];
const upload = (html: string, language?: TemplateLanguage): Promise<DocumentTemplate> =>
    templates.upload(
        ctx,
        KIND,
        Promise.resolve({
            filename: 'body.html',
            createReadStream: async function* () {
                yield Buffer.from(html);
            },
        }),
        language,
    );
const IDENTITY = { uuid: '11111111-1111-4111-8111-111111111111', number: '1000000001' };
const approved = async (html: string, language?: TemplateLanguage): Promise<DocumentTemplate> =>
    templates.approve(ctx, KIND, (await upload(html, language)).bodySha256, language);
const print = async (language: TemplateLanguage): Promise<string> => {
    const effective = await pdf.printLanguage(ctx, KIND, language);
    await pdf.renderIssued(ctx, KIND, { documentNumber: '77' }, effective, IDENTITY);
    return rendered[rendered.length - 1];
};
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: { extensions?: { code?: string } }) => String(e.extensions?.code),
    );

beforeAll(async () => {
    bucket = await createTestObjectBucket(`mivend-it-${process.pid}-${Date.now()}`);
    store = createObjectStore(bucket.env);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [DocumentTemplate],
        synchronize: true,
    });
    await db.initialize();
    for (const sql of [
        `CREATE TABLE "user" (id serial primary key, identifier varchar)`,
        `CREATE TABLE administrator (id serial primary key, "userId" int, "firstName" varchar, "lastName" varchar)`,
        `INSERT INTO "user" (id, identifier) VALUES (7, 'admin@example.test')`,
        `INSERT INTO administrator ("userId", "firstName", "lastName") VALUES (7, 'Alex', 'Reviewer')`,
    ])
        await db.query(sql);
    templates = new DocumentTemplateService(
        createTestConnection(db),
        new DocumentTemplateStorageService(store),
    );
    const browser = {
        renderUntrustedPdf: vi.fn(async (html: string) => {
            rendered.push(html);
            return Buffer.from('%PDF-1.4');
        }),
    };
    pdf = new DocumentTemplatePdfService(templates, browser as never);
});

beforeEach(async () => {
    rendered.length = 0;
    await db.query(`DELETE FROM document_template`);
    for (const k of await store.list('')) await store.delete(k);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
    await bucket.remove();
});

describe('one body per kind and language', () => {
    it('keeps the Russian and the English body side by side, each with its own file and approval', async () => {
        const ru = await approved(body('Russian'));
        const en = await upload(body('English'), 'en');
        expect([ru.language, en.language]).toEqual(['ru', 'en']);
        expect(ru.approved).toBe(true);
        expect(en.approved).toBe(false);
        expect(await store.list('document-templates/')).toHaveLength(2);
        const again = await upload(body('English 2'), 'en');
        expect(again.uuid).toBe(en.uuid);
        expect((await templates.body(ctx, KIND, 'ru')).row.approved).toBe(true);
        expect(await db.query(`SELECT count(*)::int AS n FROM document_template`)).toEqual([
            { n: 2 },
        ]);
    });

    it('lists every kind with both languages, empty ones included', async () => {
        await upload(body('Russian'));
        const entries = (await templates.list(ctx)).filter(e => e.kind === KIND);
        expect(entries.map(e => [e.language, e.row !== null])).toEqual([
            ['ru', true],
            ['en', false],
        ]);
    });

    it('serializes two uploads of the same kind and language into one row and lets the other language land', async () => {
        await Promise.all([upload(body('A')), upload(body('B')), upload(body('English'), 'en')]);
        const rows = await db.query(`SELECT language FROM document_template ORDER BY language`);
        expect(rows).toEqual([{ language: 'en' }, { language: 'ru' }]);
        expect(await store.list('document-templates/')).toHaveLength(2);
    });
});

describe('printing in a language', () => {
    it('uses the approved English body for an English print and the Russian one for Russian', async () => {
        await approved(body('Russian'));
        await approved(body('English'), 'en');
        expect(await print('en')).toContain('English 77');
        expect(await print('ru')).toContain('Russian 77');
    });

    it('uses the English default body when no English upload exists, and keeps the Russian upload for Russian', async () => {
        await approved(body('Russian'));
        expect(await templates.printLanguage(ctx, KIND, 'en')).toBe('en');
        expect(await templates.approvedBody(ctx, KIND, 'en')).toEqual({
            html: defaultBody(KIND, 'en'),
            source: 'default',
        });
        expect(await templates.approvedBody(ctx, KIND, 'ru')).toMatchObject({ source: 'uploaded' });
    });

    it('never prints an unapproved English body: it falls back to the approved Russian one', async () => {
        await approved(body('Russian'));
        await upload(body('English draft'), 'en');
        expect(await print('en')).toContain('Russian 77');
        expect(rendered.join('')).not.toContain('English draft');
    });

    it('renders exactly the language it is given and refuses an unapproved body without falling back', async () => {
        await approved(body('Russian'));
        await upload(body('English draft'), 'en');
        expect(
            await code(pdf.renderIssued(ctx, KIND, { documentNumber: '77' }, 'en', IDENTITY)),
        ).toBe('TEMPLATE_NOT_APPROVED');
        expect(rendered).toEqual([]);
    });

    it('prints the default body until an upload exists, and refuses an unapproved upload in its own language only', async () => {
        expect((await templates.approvedBody(ctx, KIND, 'ru')).source).toBe('default');
        await upload(body('Russian'));
        expect(await code(templates.approvedBody(ctx, KIND, 'ru'))).toBe('TEMPLATE_NOT_APPROVED');
        expect((await templates.approvedBody(ctx, KIND, 'en')).source).toBe('default');
        expect(rendered).toEqual([]);
    });
});
