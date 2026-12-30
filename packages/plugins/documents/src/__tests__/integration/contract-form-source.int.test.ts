import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import type { Contract, ContractCommitment } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import {
    loadCounterparty,
    loadOrganization,
    withScopeNames,
} from '../../contract-forms/contract-form-source';

// Real Postgres with only the columns the three reads touch.
const { schema, extra } = testSchemaOptions('contract_form_source');
const ctx = {} as unknown as RequestContext;
let db: DataSource;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    for (const sql of [
        `CREATE TABLE counterparty (id serial primary key, "shortName" varchar, "fullName" varchar, inn varchar, "legalAddress" varchar, kpp varchar, "edoId" varchar, "officialEmail" varchar, "mainBankAccountId" varchar)`,
        `CREATE TABLE bank_account_record ("entityId" varchar primary key, "accountNumber" varchar, "bankId" varchar, "isDeleted" boolean default false)`,
        `CREATE TABLE bank_record ("entityId" varchar primary key, name varchar, bik varchar, "correspondentAccount" varchar, "isDeleted" boolean default false)`,
        `CREATE TABLE organization_requisites (id serial primary key, "erpId" varchar, "legalName" varchar, inn varchar, "legalAddress" varchar, "bankName" varchar, "bankAccount" varchar, "bankBik" varchar, "correspondentAccount" varchar, "edoId" varchar, kpp varchar, email varchar, "signerBasis" varchar, signatories text, "signatoryName" varchar, "signatoryTitle" varchar)`,
        `CREATE TABLE manufacturer (id serial primary key, "externalId" varchar, name varchar)`,
        `CREATE TABLE collection_translation (id serial primary key, slug varchar, name varchar)`,
        `INSERT INTO counterparty ("shortName", "fullName", inn, "legalAddress", kpp, "edoId", "officialEmail", "mainBankAccountId") VALUES ('Short A', 'Full A LLC', '111', 'Street 1', '777', 'edo-a', 'a@example.test', 'acc-1'), ('Short B', NULL, '222', NULL, NULL, NULL, NULL, 'acc-del')`,
        `INSERT INTO bank_record ("entityId", name, bik, "correspondentAccount") VALUES ('bank-1', 'Bank Two', '044', '301')`,
        `INSERT INTO bank_account_record ("entityId", "accountNumber", "bankId", "isDeleted") VALUES ('acc-1', '407', 'bank-1', false), ('acc-del', '408', 'bank-1', true)`,
        `INSERT INTO organization_requisites ("erpId", "legalName", inn, "bankName", "edoId", kpp, email, "signerBasis", signatories, "signatoryName", "signatoryTitle") VALUES ('org-1', 'Seller Inc', '999', 'Bank One', 'edo-org', '770', 'org@example.test', 'the charter', '[{"role":"Руководитель","roleLabel":"x","personName":"H. Head","position":"Director"}]', 'Old', 'Old title')`,
        `INSERT INTO manufacturer ("externalId", name) VALUES ('m-1', 'Brand One'), ('m-2', NULL)`,
        `INSERT INTO collection_translation (slug, name) VALUES ('cat-c-1', 'Category One')`,
    ])
        await db.query(sql);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

const contract = (counterpartyId: string, organizationId = 'org-1'): Contract =>
    ({ counterpartyId, organizationId }) as Contract;
const commitment = (over: Partial<ContractCommitment>): ContractCommitment =>
    ({ scope: 'contract', brandManufacturerId: null, productCategoryId: null, ...over }) as never;

describe('contract form sources', () => {
    it('prefers the full legal name and falls back to the short one', async () => {
        const conn = createTestConnection(db);
        expect((await loadCounterparty(conn, ctx, contract('1'))).legalName).toBe('Full A LLC');
        expect((await loadCounterparty(conn, ctx, contract('2'))).legalName).toBe('Short B');
        expect((await loadCounterparty(conn, ctx, contract('99'))).legalName).toBeNull();
    });

    it('reads the e-mail, KPP, EDO id and the bank of the main account, and none of a deleted account', async () => {
        const conn = createTestConnection(db);
        expect(await loadCounterparty(conn, ctx, contract('1'))).toMatchObject({
            kpp: '777',
            edoId: 'edo-a',
            email: 'a@example.test',
            bankName: 'Bank Two',
            bankAccount: '407',
            bankBik: '044',
            correspondentAccount: '301',
        });
        expect(await loadCounterparty(conn, ctx, contract('2'))).toMatchObject({
            bankName: null,
            bankAccount: null,
        });
    });

    it('reads the requisites of the contract organization by its ERP id', async () => {
        const conn = createTestConnection(db);
        expect((await loadOrganization(conn, ctx, contract('1')))?.legalName).toBe('Seller Inc');
        expect(await loadOrganization(conn, ctx, contract('1'))).toMatchObject({
            edoId: 'edo-org',
            kpp: '770',
            email: 'org@example.test',
            signerBasis: 'the charter',
            signatoryName: 'Old',
        });
        expect(await loadOrganization(conn, ctx, contract('1', 'org-x'))).toBeNull();
    });

    it('names a brand or a category and keeps null for an unknown one', async () => {
        const conn = createTestConnection(db);
        const out = await withScopeNames(conn, ctx, [
            commitment({ scope: 'brand', brandManufacturerId: 'm-1' }),
            commitment({ scope: 'brand', brandManufacturerId: 'm-2' }),
            commitment({ scope: 'category', productCategoryId: 'c-1' }),
            commitment({ scope: 'category', productCategoryId: 'c-9' }),
            commitment({}),
        ]);
        expect(out.map(o => o.scopeName)).toEqual(['Brand One', 'm-2', 'Category One', null, null]);
    });
});
