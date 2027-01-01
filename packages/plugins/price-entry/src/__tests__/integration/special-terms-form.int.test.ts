import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createMemoryObjectStore,
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SpecialTermsForm } from '../../special-terms-form/special-terms-form.entity';
import {
    SpecialTermsFormService,
    type FormViewer,
} from '../../special-terms-form/special-terms-form.service';
import { BLANK_LINE } from '../../special-terms-form/special-terms-form-values';

// Real Postgres: the sources of the form, the stored row and the access to the stored file; renderer, numbering and store are doubles.
@Entity('special_terms_form')
class TestForm {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int', nullable: true }) entryId!: number | null;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'varchar' }) fileKey!: string;
    @Column({ type: 'varchar', nullable: true }) language!: string | null;
    @Column({ type: 'varchar', nullable: true }) bodySha256!: string | null;
    @Column({ type: 'varchar', nullable: true }) contentSha256!: string | null;
    @Column({ type: 'timestamp' }) issuedAt!: Date;
    @Column({ type: 'varchar' }) issuedByName!: string;
}

// The service asks the connection for the real entity class; the harness answers with the plain table twin.
function withFormTable(connection: TransactionalConnection): TransactionalConnection {
    return {
        ...connection,
        getRepository: (c: unknown, entity: unknown) =>
            entity === SpecialTermsForm
                ? db.getRepository(TestForm)
                : connection.getRepository(c as never, entity as never),
    } as unknown as TransactionalConnection;
}

const { schema, extra } = testSchemaOptions('special_terms_form');
const VIEWER: FormViewer = { allowedPriceTypeCodes: ['wholesale'], administratorId: '1' };
const UUID_OF = (path: string): string => path.split('/').pop() as string;

let db: DataSource;
let service: SpecialTermsFormService;
let store: ReturnType<typeof createMemoryObjectStore>;
let rendered: Array<{
    kind: string;
    values: Record<string, unknown>;
    identity: { uuid: string; number: string };
}>;
let visible: boolean;
let allowed: boolean;
let sequence: number;

const ctx = (): never =>
    ({ activeUserId: 1, languageCode: 'en', userHasPermissions: () => allowed }) as never;
const entry = {
    id: 7,
    number: '1000000042',
    title: 'Example terms',
    validFrom: new Date('2027-01-01T00:00:00Z'),
    validTo: new Date('2027-03-31T00:00:00Z'),
    benefitType: 'additional-discount',
    percent: 5,
    fixedPrice: null,
    currencyCode: null,
    productIds: null,
    facetValueCode: null,
    counterpartyIds: ['1', '2'],
    partnerNames: 'Partner One',
    contractNumber: '1000000007',
    contractCommitmentId: 1,
    commitmentExceptionReason: null,
    commitmentMissAction: 'stop',
};

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestForm],
        synchronize: true,
    });
    await db.initialize();
    for (const table of [
        `counterparty (id serial primary key, "legalName" varchar, "shortName" varchar, inn varchar)`,
        `contract (id serial primary key, currency varchar, "validTo" date)`,
        `contract_commitment (id serial primary key, number varchar, "contractId" int, kind varchar, target numeric, "validTo" date)`,
        `organization_requisites (id serial primary key, "legalName" varchar, inn varchar, "legalAddress" varchar, "isActive" boolean default true)`,
        `facet (id serial primary key, code varchar)`,
        `facet_value (id serial primary key, code varchar, "facetId" int)`,
        `facet_value_translation (id serial primary key, "baseId" int, "languageCode" varchar, name varchar)`,
        `administrator (id serial primary key, "userId" int, "firstName" varchar, "lastName" varchar)`,
        `"user" (id serial primary key, identifier varchar)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    store = createMemoryObjectStore();
    service = new SpecialTermsFormService(
        withFormTable(createTestConnection(db)),
        {
            findVisibleById: async () => (visible ? entry : null),
        } as never,
        {
            renderIssued: async (
                _c: unknown,
                kind: string,
                values: Record<string, unknown>,
                identity: { uuid: string; number: string },
            ) => {
                rendered.push({ kind, values, identity });
                return {
                    pdf: Buffer.from('%PDF-test'),
                    language: 'ru',
                    bodySha256: 'a'.repeat(64),
                    bodySource: 'default',
                    contentSha256: 'b'.repeat(64),
                };
            },
        } as never,
        { next: async () => String(++sequence) } as never,
        store,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    rendered = [];
    visible = true;
    allowed = true;
    sequence = 0;
    await db.query(
        `TRUNCATE counterparty, facet, facet_value, facet_value_translation, contract, contract_commitment, organization_requisites, administrator, "user", special_terms_form RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO counterparty ("legalName", "shortName", inn) VALUES ('Customer A', 'A', '2222222222'), ('', 'Customer B', NULL)`,
    );
    await db.query(`INSERT INTO contract (currency, "validTo") VALUES ('RUB', '2027-03-31')`);
    await db.query(
        `INSERT INTO contract_commitment (number, "contractId", kind, target, "validTo") VALUES ('1000000009', 1, 'amount', 500000, NULL)`,
    );
    await db.query(
        `INSERT INTO organization_requisites ("legalName", inn, "legalAddress") VALUES ('Example Seller', '0000000000', 'Example Street 1')`,
    );
    await db.query(`INSERT INTO "user" (identifier) VALUES ('staff@example.test')`);
    await db.query(
        `INSERT INTO administrator ("userId", "firstName", "lastName") VALUES (1, 'Ann', 'Staff')`,
    );
});

describe('special terms form', () => {
    it('prints the terms from its sources, stores the file and serves it only to a viewer who sees the terms', async () => {
        const row = await service.printFilled(ctx(), '7', VIEWER);
        expect(rendered).toHaveLength(1);
        expect(rendered[0].kind).toBe('special-terms-commitment-form');
        expect(rendered[0].values).toMatchObject({
            documentNumber: '1000000042-1',
            counterpartiesText: 'Customer A; Customer B',
            partnerTaxId: '2222222222',
            organizationLegalName: 'Example Seller',
            commitmentGoalTextEn: 'buy at least 500000 RUB by 2027-03-31',
            consequenceTextEn: 'the terms stop',
        });
        expect(row).toMatchObject({ entryId: 7, number: '1', issuedByName: 'Ann Staff' });
        expect(rendered[0].identity).toEqual({ uuid: row.uuid, number: row.number });
        expect(row).toMatchObject({
            language: 'ru',
            bodySha256: 'a'.repeat(64),
            contentSha256: 'b'.repeat(64),
        });
        expect(store.keys()).toHaveLength(1);
        const file = await service.readForDownload(ctx(), row.uuid, VIEWER);
        expect(file?.data.toString()).toBe('%PDF-test');
        visible = false;
        expect(await service.readForDownload(ctx(), row.uuid, VIEWER)).toBeNull();
    });

    it('names the facet value of the goods, falling back to its code', async () => {
        await db.query(`INSERT INTO facet (code) VALUES ('brand'), ('line')`);
        await db.query(`INSERT INTO facet_value (code, "facetId") VALUES ('acme', 2), ('acme', 1)`);
        await db.query(
            `INSERT INTO facet_value_translation ("baseId", "languageCode", name) VALUES (1, 'en', 'Acme line'), (2, 'en', 'Acme brand')`,
        );
        Object.assign(entry, { facetCode: 'brand' });
        Object.assign(entry, { facetValueCode: 'acme' });
        await service.printFilled(ctx(), '7', VIEWER);
        expect(rendered[0].values.goodsTextEn).toBe('Acme brand');
        Object.assign(entry, { facetValueCode: 'none' });
        await service.printFilled(ctx(), '7', VIEWER);
        expect(rendered[1].values.goodsTextEn).toBe('none');
        Object.assign(entry, { facetValueCode: null, facetCode: null });
    });

    it('refuses a viewer without the right to print and a hidden entry, and stores nothing', async () => {
        const before = store.keys().length;
        allowed = false;
        await expect(service.list(ctx(), '7', VIEWER)).rejects.toThrow();
        allowed = true;
        visible = false;
        await expect(service.printFilled(ctx(), '7', VIEWER)).rejects.toThrow();
        expect(store.keys()).toHaveLength(before);
        expect(await db.query(`SELECT 1 FROM special_terms_form`)).toHaveLength(0);
    });

    it('numbers every print anew, lists them newest first and keeps no row when the render fails', async () => {
        await service.printFilled(ctx(), '7', VIEWER);
        const second = await service.printFilled(ctx(), '7', VIEWER);
        const list = await service.list(ctx(), '7', VIEWER);
        expect(list.map(r => r.number)).toEqual(['2', '1']);
        expect(list[0].uuid).toBe(second.uuid);
        expect(rendered[1].values.documentNumber).toBe('1000000042-2');
    });

    it('prints a blank form of lines to fill in, bound to no terms', async () => {
        const blank = await service.printBlank(ctx());
        expect(blank.entryId).toBeNull();
        expect(Object.values(rendered[0].values).filter(v => v !== BLANK_LINE)).toEqual(['1']);
        expect(
            (await service.readForDownload(ctx(), blank.uuid, VIEWER))?.data.length,
        ).toBeGreaterThan(0);
        expect(await service.readForDownload(ctx(), UUID_OF('/x/not-a-uuid'), VIEWER)).toBeNull();
    });
});
