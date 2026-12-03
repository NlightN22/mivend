import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { QueryRunner } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ClientProductPurchasesService } from '../../erp-documents/client-product-purchases.service';
import { ERP_DOCUMENT_ENTITIES } from '../../erp-documents/erp-document-entities';

const { schema, extra } = testSchemaOptions('client_product_purchases');
const ctx = {} as RequestContext;
const TO = new Date('2026-12-03T00:00:00Z');
const PERIODS = [
    { code: '30d', from: new Date('2026-11-03T00:00:00Z') },
    { code: '6m', from: new Date('2026-06-03T00:00:00Z') },
];
let dataSource: DataSource;
let service: ClientProductPurchasesService;
let seq = 0;
let outer: QueryRunner | null = null;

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
        `CREATE TABLE currency_record ("entityId" varchar, code varchar, "numericCode" varchar)`,
    );
    const connection = {
        withTransaction: async (c: unknown, work: (x: unknown) => Promise<unknown>) => {
            const runner = outer;
            if (!runner) return work(c);
            await runner.query('SAVEPOINT purchases');
            try {
                const out = await work(c);
                await runner.query('RELEASE SAVEPOINT purchases');
                return out;
            } catch (error) {
                await runner.query('ROLLBACK TO SAVEPOINT purchases');
                throw error;
            }
        },
        getRepository: () => ({
            query: (sql: string, params?: unknown[]) => (outer ?? dataSource).query(sql, params),
        }),
    } as unknown as TransactionalConnection;
    service = new ClientProductPurchasesService(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE erp_sales_document, erp_sales_document_line, currency_record RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO currency_record VALUES ('rub-id','RUB','643'),('usd-id','USD','840')`,
    );
});

interface Doc {
    kind?: string;
    counterparty?: string;
    date?: string;
    posted?: boolean;
    deletionMarked?: boolean;
    isDeleted?: boolean;
    currency?: string;
    includesVat?: boolean | null;
    lines: Array<{
        product?: string;
        qty: number;
        coef?: number | null;
        amount: number;
        vat?: number;
        part?: string;
    }>;
}

async function doc(d: Doc): Promise<void> {
    seq += 1;
    const [{ id }] = await dataSource.query(
        `INSERT INTO erp_sales_document (kind,"erpId","sourceVersion",number,date,posted,"deletionMarked","isDeleted","counterpartyId",currency,"amountIncludesVat")
         VALUES ($1,$2,'1',$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [
            d.kind ?? 'goods-and-services-sale',
            `d-${seq}`,
            d.date ?? '2026-11-20T10:00:00Z',
            d.posted ?? true,
            d.deletionMarked ?? false,
            d.isDeleted ?? false,
            d.counterparty ?? 'client-1',
            d.currency ?? 'rub-id',
            d.includesVat === undefined ? true : d.includesVat,
        ],
    );
    for (const [i, l] of d.lines.entries()) {
        await dataSource.query(
            `INSERT INTO erp_sales_document_line ("documentId","lineNumber",part,"productId",quantity,coefficient,"amountMinor","vatAmountMinor")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
                id,
                i + 1,
                l.part ?? 'goods',
                l.product ?? 'p1',
                l.qty,
                l.coef === undefined ? 1 : l.coef,
                l.amount,
                l.vat ?? 0,
            ],
        );
    }
}

const read = (products = ['p1']): ReturnType<ClientProductPurchasesService['forProducts']> =>
    service.forProducts(ctx, 'client-1', products, PERIODS, TO, 2_000);

describe('ClientProductPurchasesService.forProducts', () => {
    it('sums posted realizations per product and period, base units by coefficient', async () => {
        await doc({ lines: [{ qty: 2, coef: 10, amount: 1_000 }] });
        await doc({ date: '2026-08-01T00:00:00Z', lines: [{ qty: 1, amount: 500 }] });
        expect(await read()).toEqual(
            expect.arrayContaining([
                { productErpId: 'p1', period: '30d', quantity: 20, amountMinor: 1_000 },
                { productErpId: 'p1', period: '6m', quantity: 21, amountMinor: 1_500 },
            ]),
        );
    });

    it('treats a missing or zero coefficient as one and adds VAT of a document that excludes it', async () => {
        await doc({ includesVat: false, lines: [{ qty: 3, coef: null, amount: 100, vat: 20 }] });
        await doc({ lines: [{ qty: 1, coef: 0, amount: 50, vat: 10 }] });
        const [row] = (await read()).filter(r => r.period === '30d');
        expect(row).toMatchObject({ quantity: 4, amountMinor: 120 + 50 });
    });

    it('subtracts returns of the same client and product', async () => {
        await doc({ lines: [{ qty: 5, amount: 500 }] });
        await doc({ kind: 'customer-goods-return', lines: [{ qty: 2, amount: 200 }] });
        const [row] = (await read()).filter(r => r.period === '30d');
        expect(row).toMatchObject({ quantity: 3, amountMinor: 300 });
    });

    it('ignores other clients, other products, unposted, deletion-marked, deleted, non-RUB and other kinds', async () => {
        await doc({ counterparty: 'client-2', lines: [{ qty: 1, amount: 1 }] });
        await doc({ lines: [{ product: 'p2', qty: 1, amount: 1 }] });
        await doc({ posted: false, lines: [{ qty: 1, amount: 1 }] });
        await doc({ deletionMarked: true, lines: [{ qty: 1, amount: 1 }] });
        await doc({ isDeleted: true, lines: [{ qty: 1, amount: 1 }] });
        await doc({ currency: 'usd-id', lines: [{ qty: 1, amount: 1 }] });
        await doc({ kind: 'proforma', lines: [{ qty: 1, amount: 1 }] });
        await doc({ lines: [{ qty: 1, amount: 1, part: 'services' }] });
        expect(await read()).toEqual([]);
    });

    it('accepts the currency as an alphabetic or numeric code and bounds the period', async () => {
        await doc({ currency: 'RUB', lines: [{ qty: 1, amount: 10 }] });
        await doc({ currency: '643', lines: [{ qty: 1, amount: 10 }] });
        await doc({ date: '2026-12-03T00:00:00Z', lines: [{ qty: 7, amount: 70 }] });
        await doc({ date: '2026-11-02T23:59:59Z', lines: [{ qty: 1, amount: 5 }] });
        const rows = await read();
        expect(rows.find(r => r.period === '30d')).toMatchObject({ quantity: 2, amountMinor: 20 });
        expect(rows.find(r => r.period === '6m')).toMatchObject({ quantity: 3, amountMinor: 25 });
    });

    it('reads several products in one call and nothing for an empty request', async () => {
        await doc({
            lines: [
                { qty: 1, amount: 10 },
                { product: 'p2', qty: 2, amount: 20 },
            ],
        });
        const rows = await read(['p1', 'p2']);
        expect(
            rows
                .filter(r => r.period === '30d')
                .map(r => r.productErpId)
                .sort(),
        ).toEqual(['p1', 'p2']);
        expect(await read([])).toEqual([]);
    });
});

describe('statement_timeout inside a caller transaction', () => {
    const setting = async (): Promise<string> =>
        (await (outer as QueryRunner).query(`select current_setting('statement_timeout') as v`))[0]
            .v;

    it('is restored after a read and after a failing read', async () => {
        outer = dataSource.createQueryRunner();
        await outer.startTransaction();
        try {
            const before = await setting();
            await read();
            expect(await setting()).toBe(before);
            await outer.query('DROP TABLE currency_record');
            await expect(read()).rejects.toThrow();
            expect(await setting()).toBe(before);
        } finally {
            await outer.rollbackTransaction();
            await outer.release();
            outer = null;
        }
    });
});
