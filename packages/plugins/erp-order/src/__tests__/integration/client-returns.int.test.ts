import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ClientReturnsService } from '../../erp-documents/client-returns.service';
import { ERP_DOCUMENT_ENTITIES } from '../../erp-documents/erp-document-entities';

const { schema, extra } = testSchemaOptions('client_returns');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let service: ClientReturnsService;
let seq = 0;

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
    await dataSource.query(`CREATE TABLE counterparty (id int primary key, "erpId" varchar)`);
    await dataSource.query(
        `CREATE TABLE "order" (id int primary key, code varchar, "customFieldsErporderid" varchar)`,
    );
    const connection = {
        getRepository: () => ({ query: (sql: string, p?: unknown[]) => dataSource.query(sql, p) }),
    } as unknown as TransactionalConnection;
    service = new ClientReturnsService(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE erp_sales_document RESTART IDENTITY');
    await dataSource.query('TRUNCATE counterparty, "order"');
    await dataSource.query(`INSERT INTO counterparty VALUES (1,'client-1'),(2,'client-2')`);
});

interface Doc {
    kind?: string;
    counterparty?: string;
    number?: string;
    date?: string;
    posted?: boolean;
    deletionMarked?: boolean;
    isDeleted?: boolean;
    dealId?: string;
    customerOrderId?: string;
    amount?: number;
    currency?: string;
}

async function doc(d: Doc): Promise<void> {
    seq += 1;
    await dataSource.query(
        `INSERT INTO erp_sales_document (kind,"erpId","sourceVersion",number,date,posted,"deletionMarked","isDeleted","counterpartyId","dealId","customerOrderId","totalAmountMinor",currency)
         VALUES ($1,$2,'1',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
            d.kind ?? 'customer-goods-return',
            `r-${seq}`,
            d.number ?? `${seq}`,
            d.date ?? '2026-11-20T10:00:00Z',
            d.posted ?? true,
            d.deletionMarked ?? false,
            d.isDeleted ?? false,
            d.counterparty ?? 'client-1',
            d.dealId ?? null,
            d.customerOrderId ?? null,
            d.amount ?? null,
            d.currency ?? null,
        ],
    );
}

const numbers = async (counterpartyId: string, options = {}): Promise<string[]> =>
    (await service.forCounterparty(ctx, counterpartyId, options)).items.map(i => i.number);

describe('ClientReturnsService.forCounterparty', () => {
    it('returns only posted, unmarked, undeleted returns of the own counterparty, newest first', async () => {
        await doc({ number: 'old', date: '2026-10-01T00:00:00Z' });
        await doc({ number: 'new', date: '2026-11-25T00:00:00Z' });
        await doc({ number: 'draft', posted: false });
        await doc({ number: 'marked', deletionMarked: true });
        await doc({ number: 'gone', isDeleted: true });
        await doc({ number: 'sale', kind: 'goods-and-services-sale' });
        await doc({ number: 'foreign', counterparty: 'client-2' });
        await doc({ number: 'nobody', counterparty: undefined, kind: 'customer-goods-return' });
        await dataSource.query(
            `UPDATE erp_sales_document SET "counterpartyId" = NULL WHERE number = 'nobody'`,
        );
        expect(await numbers('1')).toEqual(['new', 'old']);
        expect(await numbers('2')).toEqual(['foreign']);
    });

    it('an unknown counterparty has no returns', async () => {
        await doc({});
        expect(await numbers('99')).toEqual([]);
    });

    it('pages with the total of all', async () => {
        for (const n of ['a', 'b', 'c'])
            await doc({ number: n, date: `2026-11-0${'abc'.indexOf(n) + 1}T00:00:00Z` });
        const page = await service.forCounterparty(ctx, '1', { take: 1, skip: 1 });
        expect(page.totalItems).toBe(3);
        expect(page.items.map(i => i.number)).toEqual(['b']);
    });

    it('maps money, alpha currency and the order of the header link', async () => {
        await dataSource.query(
            `INSERT INTO "order" VALUES (7,'5001','erp-order-1'),(8,'5002','erp-order-2')`,
        );
        await doc({
            number: 'r',
            amount: 999,
            currency: '643',
            dealId: 'unknown',
            customerOrderId: 'erp-order-2',
        });
        const [item] = (await service.forCounterparty(ctx, '1')).items;
        expect(item).toMatchObject({
            number: 'r',
            amountMinor: 999,
            currency: 'RUB',
            orderCode: '5002',
        });
    });

    it('a return without any order link has no order code', async () => {
        await doc({ number: 'r' });
        expect((await service.forCounterparty(ctx, '1')).items[0].orderCode).toBeNull();
    });
});
