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
import { EquipmentSettlementService } from '../../contract-forms/equipment-settlement.service';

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
const carry = {
    equipmentDescription: 'Fridge',
    brandManufacturerId: 'm1',
    writeOffPercent: '10',
    termFrom: '2031-01-01',
    termTo: '2033-12-31',
};
const act = (
    annexUuid: string,
    outcome: string,
    more: Record<string, unknown> = {},
): Parameters<EquipmentSettlementService['issue']>[1] => ({
    annexUuid,
    outcome,
    language: 'ru',
    ...more,
});
let db: DataSource;
let service: EquipmentAnnexService;
let settlements: EquipmentSettlementService;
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
    settlements = new EquipmentSettlementService(connection, edits as never, documents, service);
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
const one = async (sql: string, params: unknown[]): Promise<Record<string, unknown>> =>
    (await db.query(sql, params))[0];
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
            settlement: null,
        });
        expect(row.number).toMatch(/^\d+$/);
        expect(values[0]).toMatchObject({
            equipmentDescription: 'Fridge, 2 pcs',
            equipmentValue: '12500.50',
            brandName: 'Brand One',
            shortfall: '9000.00',
            documentNumber: row.number,
        });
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

describe('equipment settlement act', () => {
    it('issues a write-off act and settles the annex with the outcome, time and the act', async () => {
        const annex = await original();
        const row = await settlements.issue(ctx, act(annex.uuid, 'write_off'));
        expect(row).toMatchObject({
            templateKind: 'contract-equipment-settlement-act',
            actAnnexUuid: annex.uuid,
            actOutcome: 'write_off',
            contractId: 5,
        });
        expect(row.number).toMatch(/^\d+$/);
        const settled = await one(`SELECT * FROM contract_document WHERE uuid = $1`, [annex.uuid]);
        expect(settled).toMatchObject({ settlement: 'write_off', settledByActUuid: row.uuid });
        expect(settled.settledAt).not.toBeNull();
        expect(values.at(-1)).toMatchObject({ annexNumber: annex.number, shortfall: '9000.00' });
    });

    it('carry-over issues the next annex worth the unrepaid part and links both', async () => {
        const annex = await original();
        const row = await settlements.issue(
            ctx,
            act(annex.uuid, 'carry_over', { carryOver: carry }),
        );
        const next = await one(`SELECT * FROM contract_document WHERE "previousAnnexUuid" = $1`, [
            annex.uuid,
        ]);
        expect(next).toMatchObject({
            templateKind: KIND,
            annexValueMinor: '900000',
            annexWriteOffPercent: '10.00',
            annexTermFrom: '2031-01-01',
        });
        expect(values.at(-1)?.outcomeText).toContain(String(next.number));
        expect(row.actOutcome).toBe('carry_over');
        expect(await count()).toBe(3);
    });

    it('return keeps the returned equipment on the act', async () => {
        const annex = await original();
        const row = await settlements.issue(
            ctx,
            act(annex.uuid, 'return', { returnedEquipment: 'Fridge, 2 pcs' }),
        );
        expect(row.returnedEquipment).toBe('Fridge, 2 pcs');
    });

    it('refuses a second act and an act without an unrepaid part, and stores nothing more', async () => {
        const annex = await original();
        await settlements.issue(ctx, act(annex.uuid, 'write_off'));
        await expect(settlements.issue(ctx, act(annex.uuid, 'write_off'))).rejects.toThrow(
            /already settled/,
        );
        const fresh = await original();
        blocks = [{ ...block, shortfallMinor: null }];
        await expect(settlements.issue(ctx, act(fresh.uuid, 'write_off'))).rejects.toThrow(
            /no unrepaid part/,
        );
        expect(await count()).toBe(3);
    });

    it('ends with exactly one act and one next annex when eight staff members issue at once', async () => {
        const annex = await original();
        const results = await Promise.allSettled(
            Array.from({ length: 8 }, () =>
                settlements.issue(ctx, act(annex.uuid, 'carry_over', { carryOver: carry })),
            ),
        );
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results.filter(r => r.status === 'rejected')) {
            expect(String((r as PromiseRejectedResult).reason)).toMatch(/already settled/);
        }
        expect(await count()).toBe(3);
    });

    it('refuses a form that is not an annex and an annex of a contract the caller does not see', async () => {
        const form = await one(
            `INSERT INTO contract_document (uuid, "contractId", "templateKind", number, "fileKey", "issuedAt", "issuedByName")
             VALUES (gen_random_uuid(), 5, 'contract-framework', '1', 'k', now(), 'x') RETURNING uuid`,
            [],
        );
        await expect(settlements.issue(ctx, act(String(form.uuid), 'write_off'))).rejects.toThrow(
            /annex not found/,
        );
        const annex = await original();
        visible = false;
        await expect(settlements.issue(ctx, act(annex.uuid, 'write_off'))).rejects.toThrow(
            /annex not found/,
        );
    });
});
