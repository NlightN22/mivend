import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

import { ContractDocument } from '../../contract-forms/contract-document.entity';
import { ContractDocumentService } from '../../contract-forms/contract-document.service';

vi.mock('../../contract-forms/contract-form-source', () => ({
    loadCounterparty: async () => ({ legalName: 'Buyer', inn: '1', legalAddress: 'A' }),
    loadOrganization: async () => null,
    loadPriceTypeName: async () => null,
    withScopeNames: async (_c: unknown, _x: unknown, rows: unknown[]) => rows,
}));

PrimaryGeneratedColumn()(ContractDocument.prototype, 'id');

const FILE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const { schema, extra } = testSchemaOptions('contract_registration_sheet');
const ctx = {} as unknown as RequestContext;
let db: DataSource;
let service: ContractDocumentService;
let fileRow: Record<string, unknown> | null;
let visible: boolean;
let writable: boolean;
let renders: number;
let sequence: number;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ContractDocument],
        synchronize: true,
    });
    await db.initialize();
    const connection = createTestConnection(db);
    const renderer = {
        printLanguage: async (_c: unknown, _k: string, language: string) => language,
        renderIssued: async () => {
            renders += 1;
            await new Promise(resolve => setTimeout(resolve, 20));
            return {
                pdf: Buffer.from('pdf'),
                language: 'ru',
                bodySha256: 'a'.repeat(64),
                bodySource: 'default',
                contentSha256: 'b'.repeat(64),
            };
        },
    };
    service = new ContractDocumentService(
        connection,
        { findVisible: async () => (visible ? { id: 5, number: '42' } : null) } as never,
        {} as never,
        renderer as never,
        { next: async () => String(1000000000 + ++sequence) } as never,
        { findByUuid: async () => fileRow } as never,
        {
            findWritableContract: async () => {
                if (!writable) throw new Error('no write scope');
                return {};
            },
        } as never,
        createMemoryObjectStore(),
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query('DELETE FROM contract_document');
    visible = true;
    writable = true;
    renders = 0;
    sequence = 0;
    fileRow = {
        uuid: FILE,
        contractId: '5',
        amendmentId: null,
        fileName: 'scan.pdf',
        sha256: 'c'.repeat(64),
        origin: 'client-form',
        signedOn: '2026-12-01',
        confirmedAt: new Date('2026-12-02T10:00:00Z'),
        confirmedBy: 'Ann Manager',
    };
});

describe('contract registration sheet', () => {
    it('issues one sheet for a confirmed file, with the file it was issued for, language and hashes', async () => {
        const row = await service.printRegistrationSheet(ctx, FILE, 'ru');
        expect(row).toMatchObject({
            templateKind: 'contract-registration-sheet',
            sourceFileUuid: FILE,
            contractId: 5,
            language: 'ru',
            bodySha256: 'a'.repeat(64),
            bodySource: 'default',
            contentSha256: 'b'.repeat(64),
        });
        expect(row.number).toMatch(/^\d+$/);
    });

    it('returns the first sheet on a second call and renders once', async () => {
        const first = await service.printRegistrationSheet(ctx, FILE, 'ru');
        const second = await service.printRegistrationSheet(ctx, FILE, 'en');
        expect(second.uuid).toBe(first.uuid);
        expect(renders).toBe(1);
    });

    it('ends with one sheet and one render when eight staff members issue at once', async () => {
        const rows = await Promise.all(
            Array.from({ length: 8 }, () => service.printRegistrationSheet(ctx, FILE, 'ru')),
        );
        expect(new Set(rows.map(r => r.uuid)).size).toBe(1);
        expect(renders).toBe(1);
        const [{ count }] = await db.query(
            `SELECT count(*)::int AS count FROM contract_document WHERE "sourceFileUuid" = $1`,
            [FILE],
        );
        expect(count).toBe(1);
    });

    it('is refused before the signature is confirmed and renders nothing', async () => {
        fileRow = { ...fileRow, confirmedAt: null };
        await expect(service.printRegistrationSheet(ctx, FILE, 'ru')).rejects.toThrow(
            /not confirmed/,
        );
        expect(renders).toBe(0);
    });

    it('treats a file of a contract the caller does not see, an unknown file and a malformed id as missing', async () => {
        visible = false;
        await expect(service.printRegistrationSheet(ctx, FILE, 'ru')).rejects.toThrow(/not found/);
        visible = true;
        fileRow = null;
        await expect(service.printRegistrationSheet(ctx, FILE, 'ru')).rejects.toThrow(/not found/);
        await expect(service.printRegistrationSheet(ctx, 'nope', 'ru')).rejects.toThrow(
            /not found/,
        );
        expect(renders).toBe(0);
    });

    it('is refused for a caller who sees the contract but may not write to it, and renders nothing', async () => {
        writable = false;
        await expect(service.printRegistrationSheet(ctx, FILE, 'ru')).rejects.toThrow(/not found/);
        expect(renders).toBe(0);
    });

    it('refuses to print the sheet through the generic form print', async () => {
        await expect(service.print(ctx, '5', 'contract-registration-sheet', null)).rejects.toThrow(
            /confirmed file/,
        );
    });
});
