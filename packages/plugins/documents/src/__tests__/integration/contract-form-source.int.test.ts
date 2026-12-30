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
        `CREATE TABLE counterparty (id serial primary key, "shortName" varchar, "fullName" varchar, inn varchar, "legalAddress" varchar)`,
        `CREATE TABLE organization_requisites (id serial primary key, "erpId" varchar, "legalName" varchar, inn varchar, "legalAddress" varchar, "bankName" varchar, "bankAccount" varchar, "bankBik" varchar, "correspondentAccount" varchar)`,
        `CREATE TABLE manufacturer (id serial primary key, "externalId" varchar, name varchar)`,
        `CREATE TABLE collection_translation (id serial primary key, slug varchar, name varchar)`,
        `INSERT INTO counterparty ("shortName", "fullName", inn, "legalAddress") VALUES ('Short A', 'Full A LLC', '111', 'Street 1'), ('Short B', NULL, '222', NULL)`,
        `INSERT INTO organization_requisites ("erpId", "legalName", inn, "bankName") VALUES ('org-1', 'Seller Inc', '999', 'Bank One')`,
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

    it('reads the requisites of the contract organization by its ERP id', async () => {
        const conn = createTestConnection(db);
        expect((await loadOrganization(conn, ctx, contract('1')))?.legalName).toBe('Seller Inc');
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
