import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateSettlementPartsService } from '../../rebate-settlement-parts.service';
import type { OutboundLine } from '../../rebate-settlement-outbound.service';

// Real Postgres: the organization of a line comes from its sale document; a re-run keeps the same rows.
const { schema, extra } = testSchemaOptions('rebate_parts');
const ctx = {} as never;
const S = { uuid: '77777777-7777-4777-8777-777777777777', number: '1000000002' };

let db: DataSource;
let service: RebateSettlementPartsService;

const line = (doc: string, rebate: number, base?: string): OutboundLine => ({
    documentId: doc,
    documentType: base ? 'return' : 'sale',
    ...(base ? { baseDocumentId: base } : {}),
    productErpId: 'p',
    quantity: null,
    baseAmount: rebate * 50,
    rebateAmount: rebate,
});

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE settlement_document (id serial primary key, "erpId" varchar)`);
    await db.query(
        `CREATE TABLE settlement_document_entry (id serial primary key, "documentId" int, "organizationErpId" varchar)`,
    );
    await db.query(`CREATE TABLE rebate_settlement_part (id serial primary key, uuid uuid, "settlementUuid" uuid,
        "organizationId" varchar, number varchar, amount bigint, "erpTransferStatus" varchar default 'not_sent')`);
    await db.query(
        `CREATE UNIQUE INDEX ON rebate_settlement_part ("settlementUuid", "organizationId")`,
    );
    service = new RebateSettlementPartsService(createTestConnection(db));
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE settlement_document, settlement_document_entry, rebate_settlement_part RESTART IDENTITY`,
    );
    for (const [doc, org] of [
        ['d1', 'org-b'],
        ['d2', 'org-a'],
        ['d3', 'org-c'],
        ['d4', 'org-a'],
    ]) {
        const [{ id }] = await db.query(
            `INSERT INTO settlement_document ("erpId") VALUES ($1) RETURNING id`,
            [doc],
        );
        await db.query(
            `INSERT INTO settlement_document_entry ("documentId", "organizationErpId") VALUES ($1, $2)`,
            [id, org],
        );
    }
});

describe('RebateSettlementPartsService on real Postgres', () => {
    const lines = [
        line('d1', 10),
        line('d2', 20),
        line('d3', 5),
        line('d4', 3),
        line('r1', -4, 'd2'),
    ];

    it('splits three organizations so the parts add up, a return follows its sale', async () => {
        const parts = (await service.partsOf(ctx, S, ['org-a', 'org-b', 'org-c'], lines))!;
        expect(parts.map(p => [p.organizationId, p.number, p.amount])).toEqual([
            ['org-a', '1000000002-01', 19],
            ['org-b', '1000000002-02', 10],
            ['org-c', '1000000002-03', 5],
        ]);
        expect(parts.reduce((t, p) => t + p.amount, 0)).toBe(34);
        expect(parts.flatMap(p => p.lines)).toHaveLength(lines.length);
    });

    it('keeps the same rows and uuids on a second run', async () => {
        const first = await service.partsOf(ctx, S, ['org-a', 'org-b', 'org-c'], lines);
        const second = await service.partsOf(ctx, S, ['org-a', 'org-b', 'org-c'], lines);
        expect(second!.map(p => p.uuid)).toEqual(first!.map(p => p.uuid));
        expect(await db.query(`SELECT 1 FROM rebate_settlement_part`)).toHaveLength(3);
    });

    it('refuses a line whose document has no organization yet', async () => {
        expect(
            await service.partsOf(
                ctx,
                S,
                ['org-a', 'org-b', 'org-c'],
                [...lines, line('unknown', 1)],
            ),
        ).toBeNull();
    });

    it('sends no document for an organization whose lines pay nothing', async () => {
        const parts = await service.partsOf(
            ctx,
            S,
            ['org-a', 'org-b', 'org-c'],
            [line('d1', 10), line('d2', 0), line('d3', 5)],
        );
        expect(parts!.map(p => [p.organizationId, p.number, p.amount])).toEqual([
            ['org-b', '1000000002-02', 10],
            ['org-c', '1000000002-03', 5],
        ]);
    });
});
