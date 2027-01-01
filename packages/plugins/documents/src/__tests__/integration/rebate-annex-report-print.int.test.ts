import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createMemoryObjectStore,
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import {
    RebateAccrualSlice,
    RebateAgreement,
    RebateAgreementDocument,
    RebateAgreementDocumentService,
    RebateDocumentRenderPort,
    RebateDocumentStorageService,
    RebateFactPort,
    type RebateTurnoverFilter,
} from '@mivend/plugin-rebate';

import { DocumentTemplatePdfService } from '../../templates/document-template-pdf.service';

// Real Postgres; the template store and the PDF browser are faked, the template engine is real.
const { schema, extra } = testSchemaOptions('rebate_annex_report');
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PARTNER = '11111111-1111-4111-8111-111111111111';
const ctx = { activeUserId: 7, userHasPermissions: () => true } as unknown as RequestContext;
const BODIES: Record<string, string> = {
    'rebate-agreement-annex':
        '<p>{{documentNumber}}|{{goodsTextEn}}|{{counterpartiesTextEn}}|{{payoutLimitTextEn}}|{{accrualRuleTextEn}}</p>',
    'rebate-accrual-report':
        '<p>{{reportMonth}}|{{accruedInMonth}}|{{accruedToDate}}</p><table>{{accrualRows}}</table>',
};

PrimaryGeneratedColumn()(RebateAgreement.prototype, 'id');
PrimaryGeneratedColumn()(RebateAgreementDocument.prototype, 'id');
PrimaryGeneratedColumn()(RebateAccrualSlice.prototype, 'id');

let db: DataSource;
let prints: RebateAgreementDocumentService;
let scope: RebateTurnoverFilter | null;
const rendered: string[] = [];
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: { extensions?: { code?: string } }) => String(e.extensions?.code),
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [RebateAgreement, RebateAgreementDocument, RebateAccrualSlice],
        synchronize: true,
    });
    await db.initialize();
    for (const sql of [
        `CREATE TABLE "user" (id serial primary key, identifier varchar)`,
        `CREATE TABLE administrator (id serial primary key, "userId" int, "firstName" varchar, "lastName" varchar)`,
        `CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`,
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
        `CREATE TABLE counterparty (id serial primary key, inn varchar, "legalName" varchar)`,
        `CREATE TABLE manufacturer (id serial primary key, "externalId" varchar, name varchar)`,
        `CREATE TABLE organization_requisites (id serial primary key, "isActive" boolean, "legalName" varchar, inn varchar, "legalAddress" varchar, "bankName" varchar, "bankAccount" varchar, "bankBik" varchar, "correspondentAccount" varchar)`,
        `CREATE SEQUENCE document_number`,
        `INSERT INTO partner (id, uuid, name) VALUES (1, '${PARTNER}', 'Example Partner')`,
        `INSERT INTO counterparty (id, inn, "legalName") VALUES (1, '1111111111', 'Example Buyer')`,
        `INSERT INTO manufacturer ("externalId", name) VALUES ('m1', 'Example Brand')`,
    ])
        await db.query(sql);
    const connection = createTestConnection(db);
    const port = new RebateDocumentRenderPort();
    const pdf = new DocumentTemplatePdfService(
        {
            approvedBody: async (_: unknown, kind: string) => ({
                html: BODIES[kind],
                source: 'uploaded',
            }),
        } as never,
        {
            renderUntrustedPdf: async (html: string) => {
                rendered.push(html);
                return Buffer.from('%PDF-1.4');
            },
        } as never,
    );
    port.register({
        renderIssued: (c, kind, values, identity) =>
            pdf.renderIssued(c, kind, values, 'ru', identity),
    });
    const facts = new RebateFactPort();
    facts.registerFilter({
        filter: async () => scope,
        describe: async () => {
            throw new Error('not used');
        },
    });
    prints = new RebateAgreementDocumentService(
        connection,
        { assertAgreement: async () => undefined } as never,
        port,
        new RebateDocumentStorageService(createMemoryObjectStore()),
        {
            next: async () =>
                String((await db.query(`SELECT nextval('document_number') AS n`))[0].n),
        } as never,
        facts,
    );
});

beforeEach(async () => {
    rendered.length = 0;
    scope = { counterpartyIds: null, include: [], exclude: [] };
    for (const t of ['rebate_accrual_slice', 'rebate_agreement_document', 'rebate_agreement'])
        await db.query(`DELETE FROM ${t}`);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, version, "partnerUuid", currency, status, "templateUuid", "templateVersion", "periodFrom", "periodTo", "settlementInterval", metric, scale)
         VALUES ('${AGREEMENT}', '1001', 1, '${PARTNER}', 'EUR', 'draft', '${PARTNER}', 1, '2025-01-01', '2025-12-31', 'quarter', 'turnover', '[{"threshold":100000,"ratePercent":2}]')`,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('printing annex 1', () => {
    it('numbers each print and names the goods and counterparties the accrual counts', async () => {
        scope = { counterpartyIds: [1], include: [{ manufacturerIds: ['m1'] }], exclude: [] };
        const doc = await prints.printAnnex(ctx, AGREEMENT);
        expect(rendered[0]).toContain(
            `${doc.number}|brands: Example Brand|Example Buyer|no limit|`,
        );
        expect(rendered[0]).toContain('Settled quarterly');
        const next = await prints.printAnnex(ctx, AGREEMENT);
        expect(Number(next.number)).toBeGreaterThan(Number(doc.number));
    });

    it('records the language and both hashes of what it printed under the uuid of the row', async () => {
        scope = { counterpartyIds: [1], include: [{ manufacturerIds: ['m1'] }], exclude: [] };
        const doc = await prints.printAnnex(ctx, AGREEMENT);
        expect(doc).toMatchObject({
            language: 'ru',
            bodySha256: expect.stringMatching(/^[0-9a-f]{64}$/),
            contentSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        });
        const [row] = await db.query(
            `SELECT "bodySha256", "contentSha256", uuid FROM rebate_agreement_document WHERE uuid = $1`,
            [doc.uuid],
        );
        expect(row.bodySha256).toBe(doc.bodySha256);
    });

    it('is refused when the goods or counterparties cannot be listed exactly', async () => {
        for (const value of [
            null,
            { counterpartyIds: null, include: [{ manufacturerIds: ['gone'] }], exclude: [] },
            { counterpartyIds: [], include: [], exclude: [] },
        ]) {
            scope = value;
            expect(await code(prints.printAnnex(ctx, AGREEMENT))).toBe(
                'REBATE_ANNEX_SCOPE_UNKNOWN',
            );
        }
        expect(await db.query(`SELECT 1 FROM rebate_agreement_document`)).toEqual([]);
    });
});

describe('printing the monthly accrual report', () => {
    const slice = (to: string, amount: number, version = 1): Promise<unknown> =>
        db.query(
            `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", "factBase", "ratePercent", "amountAccrued", "factDataDate")
             VALUES (gen_random_uuid(), '${AGREEMENT}', ${version}, '2025-01-01', '${to}', 500000, 2, ${amount}, '${to}')`,
        );
    const activate = (): Promise<unknown> =>
        db.query(`UPDATE rebate_agreement SET status = 'active'`);

    it('sums the booked rows of the month and up to its end', async () => {
        await activate();
        await slice('2025-01-31', 1000);
        await slice('2025-02-07', 300);
        await slice('2025-02-28', -100);
        await slice('2025-03-01', 7000);
        await slice('2025-02-10', 9999, 2);
        const doc = await prints.printAccrualReport(ctx, AGREEMENT, '2025-02');
        expect(doc.reportMonth).toBe('2025-02');
        expect(rendered[0]).toContain('2025-02|2.00|12.00');
        expect(rendered[0].match(/<tr>/g)).toHaveLength(2);
    });

    it('is refused for a draft, a month outside the period and a month without bookings', async () => {
        const print = (month: string): Promise<string> =>
            code(prints.printAccrualReport(ctx, AGREEMENT, month));
        expect(await print('2025-02')).toBe('REBATE_REPORT_NOT_ACTIVE');
        await activate();
        expect(await print('2024-12')).toBe('REBATE_REPORT_MONTH_INVALID');
        expect(await print('2025-02')).toBe('REBATE_REPORT_NO_ACCRUAL');
        expect(rendered).toEqual([]);
    });
});
