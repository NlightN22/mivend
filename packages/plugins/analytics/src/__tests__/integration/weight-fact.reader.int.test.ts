import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import type { SalesLineRow, SalesLinesRequest } from '../../sales-lines/sales-lines.client';
import { ContractConsumptionUnavailableError } from '@mivend/plugin-counterparty';
import { WeightFactReader, type WeightSubject } from '../../sales-lines/weight-fact.reader';

// Real Postgres for the document to contract lookup; analytics is the double.
const { schema, extra } = testSchemaOptions('weight_fact_reader');
const ctx = {} as never;

let db: DataSource;

const line = (documentId: string, patch: Partial<SalesLineRow> = {}): SalesLineRow => ({
    setId: 'a',
    documentId,
    documentType: 'SALE',
    documentNumber: '',
    documentDate: new Date('2026-03-01T00:00:00Z'),
    baseDocumentId: '',
    productId: 'p',
    currency: '643',
    quantity: '1.000',
    quantityUnknown: false,
    amount: '100.00',
    amountUnknown: false,
    weightKg: '10.000',
    weightUnknown: false,
    ...patch,
});

const subject = (patch: Partial<WeightSubject> = {}): WeightSubject => ({
    key: 'a',
    counterpartyErpIds: ['c1'],
    organizationIds: ['org'],
    from: '2026-01-01',
    to: '2026-12-31',
    manufacturerId: null,
    productCategoryId: null,
    ...patch,
});

const LINES = [
    line('mine'),
    line('mine', { documentType: 'RETURN', weightKg: '-2.500' }),
    line('mine', { weightKg: '', weightUnknown: true, amount: '40.00' }),
    line('other-contract'),
    line('not-mirrored'),
    line('no-contract'),
];

let asked: SalesLinesRequest[];
const reader = (): WeightFactReader => {
    asked = [];
    return new WeightFactReader(
        createTestConnection(db),
        {
            listSalesLines: async (request: SalesLinesRequest) => {
                asked.push(request);
                return { lines: LINES, nextPageToken: '' };
            },
        } as never,
        { resolver: async () => () => 'RUB' } as never,
    );
};

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE erp_sales_document ("erpId" varchar, "contractId" varchar)`);
    await db.query(
        `INSERT INTO erp_sales_document VALUES ('mine', 'k1'), ('other-contract', 'k2'), ('no-contract', NULL)`,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

describe('weight fact reader', () => {
    it('counts only the documents of the contract and reports what it left out', async () => {
        const figures = await reader().read(ctx, [subject({ contractErpId: 'k1' })]);
        expect(figures.get('a')).toEqual([
            expect.objectContaining({
                weightKg: '7.500',
                leftOut: {
                    lines: 1,
                    unknownDocuments: 2,
                    amounts: [{ currency: 'RUB', amount: '40.000' }],
                },
            }),
        ]);
        expect(asked[0]).toMatchObject({
            to: new Date('2027-01-01T00:00:00Z'),
            counterpartySets: [{ setId: 'a', counterpartyIds: ['c1'] }],
        });
    });

    it('counts every document for a partner subject', async () => {
        const figures = await reader().read(ctx, [subject()]);
        expect(figures.get('a')?.[0].weightKg).toBe('37.500');
    });

    it('reports a read above its limits as unavailable, never as zero', async () => {
        const many = Array.from({ length: 101 }, (_, i) =>
            subject({
                key: `k${i}`,
                from: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
                to: `2026-12-${String(Math.floor(i / 28) + 1).padStart(2, '0')}`,
            }),
        );
        await expect(reader().read(ctx, many)).rejects.toBeInstanceOf(
            ContractConsumptionUnavailableError,
        );
    });
});
