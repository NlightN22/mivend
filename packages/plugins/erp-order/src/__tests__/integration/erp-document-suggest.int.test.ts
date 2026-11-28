import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { CounterpartyService } from '@mivend/plugin-counterparty';
import {
    createTestSchema,
    dropTestSchema,
    foldKey,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ERP_DOCUMENT_ENTITIES } from '../../erp-documents/erp-document-entities';
import { ErpDocumentSuggestService } from '../../erp-document-list/erp-document-suggest.service';

const { schema, extra } = testSchemaOptions('erp_document_suggest');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let service: ErpDocumentSuggestService;
let visibleIds: string[] | null = null;

async function addContract(name: string, counterpartyId: string): Promise<void> {
    await dataSource.query(
        `INSERT INTO contract ("erpId", name, "counterpartyId", "searchKey") VALUES ($1, $2, $3, $4)`,
        [`k-${name}-${counterpartyId}`, name, counterpartyId, foldKey(name)],
    );
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ERP_DOCUMENT_ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE organization_requisites ("erpId" varchar, "legalName" varchar, "searchKey" text)`,
    );
    await dataSource.query(
        `CREATE TABLE contract ("erpId" varchar, name varchar, "counterpartyId" varchar, "searchKey" text)`,
    );
    const connection = {
        getRepository: (_ctx: unknown, target: unknown) =>
            dataSource.getRepository(target as never),
    } as unknown as TransactionalConnection;
    const counterparties = {
        visibleIdsSql: async () =>
            visibleIds
                ? { sql: 'SELECT unnest(CAST(:visibleIds AS text[]))', params: { visibleIds } }
                : null,
    } as unknown as CounterpartyService;
    service = new ErpDocumentSuggestService(connection, counterparties);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    visibleIds = null;
    await dataSource.query('TRUNCATE contract, organization_requisites');
    await addContract('Supply 2026', '1');
    await addContract('Supply 2026', '2');
    await addContract('Retail 2026', '2');
    await addContract('Hidden agreement', '3');
    for (const name of ['Alpha Trade', 'Beta Trade']) {
        await dataSource.query(
            `INSERT INTO organization_requisites ("erpId", "legalName", "searchKey") VALUES ($1, $2, $3)`,
            [name, name, foldKey(name)],
        );
    }
});

describe('ERP document filter suggestions (real Postgres)', () => {
    it('lists the first contracts on an empty prefix, each name once', async () => {
        expect(await service.suggest(ctx, 'contract', '')).toEqual([
            'Hidden agreement',
            'Retail 2026',
            'Supply 2026',
        ]);
    });

    it('stays inside the visible counterparties', async () => {
        visibleIds = ['1'];
        expect(await service.suggest(ctx, 'contract', '')).toEqual(['Supply 2026']);
        visibleIds = [];
        expect(await service.suggest(ctx, 'contract', '')).toEqual([]);
    });

    it('searches forgivingly and ranks the prefix first', async () => {
        expect(await service.suggest(ctx, 'contract', 'RETAIL')).toEqual(['Retail 2026']);
        expect(await service.suggest(ctx, 'organization', 'trade')).toEqual([
            'Alpha Trade',
            'Beta Trade',
        ]);
    });

    it('refuses a field without suggestions', async () => {
        await expect(service.suggest(ctx, 'customer', '')).rejects.toThrow();
    });
});
