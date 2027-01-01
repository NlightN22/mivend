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
import { EquipmentAnnexService } from '../../contract-forms/equipment-annex.service';

vi.mock('../../contract-forms/contract-form-source', () => ({
    loadCounterparty: async () => ({ legalName: 'Buyer', inn: '1', legalAddress: 'A' }),
    loadOrganization: async () => null,
    loadPriceTypeName: async () => null,
    withScopeNames: async (_c: unknown, _x: unknown, rows: unknown[]) => rows,
}));

PrimaryGeneratedColumn()(ContractDocument.prototype, 'id');

const KIND = 'contract-equipment-annex';
const { schema, extra } = testSchemaOptions('contract_equipment_annex');
const ctx = {} as unknown as RequestContext;
const block = {
    state: 'OK',
    brandManufacturerId: 'm1',
    valueMinor: '1250050',
    writeOffPercent: '15.00',
    validFrom: '2026-01-10',
    validTo: '2030-01-09',
    remainingMinor: '900000',
    shortfallMinor: '900000',
};
let db: DataSource;
let service: EquipmentAnnexService;
let visible: boolean;
let blocks: unknown[];
let values: Array<Record<string, unknown>>;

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
    await db.query(`CREATE TABLE manufacturer ("externalId" varchar, name varchar)`);
    await db.query(`INSERT INTO manufacturer VALUES ('m1', 'Brand One')`);
    await db.query(`CREATE SEQUENCE annex_number_seq START 1000000001`);
    const renderer = {
        printLanguage: async (_c: unknown, _k: string, language: string) => language,
        renderIssued: async (
            _c: unknown,
            _k: string,
            v: Record<string, unknown>,
            language: string,
        ) => {
            values.push(v);
            await new Promise(resolve => setTimeout(resolve, 20));
            return {
                pdf: Buffer.from('pdf'),
                language,
                bodySha256: 'a'.repeat(64),
                bodySource: 'default',
                contentSha256: 'b'.repeat(64),
            };
        },
    };
    const connection = createTestConnection(db);
    const edits = {
        findVisible: async () =>
            visible ? { id: 5, number: '42', contractDate: '2026-01-10', currency: 'RUB' } : null,
    };
    const documents = new ContractDocumentService(
        connection,
        edits as never,
        {} as never,
        renderer as never,
        {
            next: async () => {
                const [{ n }] = await db.query(`SELECT nextval('annex_number_seq')::text AS n`);
                return n;
            },
        } as never,
        {} as never,
        {} as never,
        createMemoryObjectStore(),
    );
    service = new EquipmentAnnexService(connection, edits as never, documents, {
        forContracts: async () => blocks,
    } as never);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query('DELETE FROM contract_document');
    visible = true;
    blocks = [block];
    values = [];
});

const count = async (): Promise<number> =>
    (await db.query(`SELECT count(*)::int AS count FROM contract_document`))[0].count;
const original = (): Promise<ContractDocument> =>
    service.issue(ctx, '5', { equipmentDescription: 'Fridge', language: 'ru' });

describe('equipment annex issue', () => {
    it('issues an annex linked to the contract with the block figures, terms, language and hashes', async () => {
        const row = await service.issue(ctx, '5', {
            equipmentDescription: 'Fridge, 2 pcs',
            language: 'en',
        });
        expect(row).toMatchObject({
            templateKind: KIND,
            contractId: 5,
            language: 'en',
            bodySha256: 'a'.repeat(64),
            contentSha256: 'b'.repeat(64),
            annexValueMinor: '1250050',
            annexBrandId: 'm1',
            annexTermTo: '2030-01-09',
            previousAnnexUuid: null,
        });
        expect(row.number).toMatch(/^\d+$/);
        expect(values[0]).toMatchObject({
            equipmentDescription: 'Fridge, 2 pcs',
            equipmentValue: '12500.50',
            brandName: 'Brand One',
            documentNumber: row.number,
        });
        expect(values[0]).not.toHaveProperty('shortfall');
    });

    it('makes a new document with its own uuid and number on every print', async () => {
        const [a, b] = await Promise.all([original(), original()]);
        expect(a.uuid).not.toBe(b.uuid);
        expect(a.number).not.toBe(b.number);
        expect(await count()).toBe(2);
    });

    it('is refused without equipment, without a description and for a hidden contract, and stores nothing', async () => {
        blocks = [];
        await expect(original()).rejects.toThrow(/no equipment/);
        blocks = [block];
        await expect(
            service.issue(ctx, '5', { equipmentDescription: '', language: 'ru' }),
        ).rejects.toThrow(/description is required/);
        visible = false;
        await expect(original()).rejects.toThrow(/Contract not found/);
        expect(await count()).toBe(0);
    });
});
