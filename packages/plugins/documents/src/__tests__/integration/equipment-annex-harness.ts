import { DataSource, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import { Contract } from '@mivend/plugin-counterparty';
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
import { EquipmentSettlementApplyService } from '../../contract-forms/equipment-settlement-apply.service';
import { EquipmentSettlementService } from '../../contract-forms/equipment-settlement.service';

PrimaryGeneratedColumn()(ContractDocument.prototype, 'id');

export const ctx = {} as unknown as RequestContext;
export const block = {
    state: 'OK',
    brandManufacturerId: 'm1',
    valueMinor: '1250050',
    writeOffPercent: '15.00',
    validFrom: '2026-01-10',
    validTo: '2030-01-09',
    writtenOffMinor: '350050',
    remainingMinor: '900000',
    shortfallMinor: '900000',
};
export const carry = {
    equipmentDescription: 'Fridge',
    brandManufacturerId: 'm1',
    writeOffPercent: '10',
    termFrom: '2031-01-01',
    termTo: '2033-12-31',
};

export interface AnnexHarness {
    db: DataSource;
    annexes: EquipmentAnnexService;
    settlements: EquipmentSettlementService;
    apply: EquipmentSettlementApplyService;
    state: { visible: boolean; blocks: unknown[]; values: Array<Record<string, unknown>> };
    count: () => Promise<number>;
    one: (sql: string, params: unknown[]) => Promise<Record<string, unknown>>;
    original: () => Promise<ContractDocument>;
    reset: () => Promise<void>;
    close: () => Promise<void>;
}

// Real Postgres with the contract_document table, a counting renderer and the equipment block set by the test.
export async function createAnnexHarness(name: string): Promise<AnnexHarness> {
    const { schema, extra } = testSchemaOptions(name);
    await createTestSchema(schema);
    const db = new DataSource({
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
    const state: AnnexHarness['state'] = { visible: true, blocks: [block], values: [] };
    const renderer = {
        printLanguage: async (_c: unknown, _k: string, language: string) => language,
        renderIssued: async (
            _c: unknown,
            _k: string,
            v: Record<string, unknown>,
            language: string,
        ) => {
            state.values.push(v);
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
    const base = createTestConnection(db);
    const connection = {
        ...base,
        getRepository: (tx: never, entity: unknown) =>
            entity === Contract
                ? {
                      findOneBy: async () => ({
                          id: 5,
                          number: '42',
                          contractDate: '2026-01-10',
                          currency: 'RUB',
                      }),
                  }
                : (
                      base as never as { getRepository: (t: never, e: unknown) => unknown }
                  ).getRepository(tx, entity),
    } as never as typeof base;
    const edits = {
        findVisible: async () =>
            state.visible
                ? { id: 5, number: '42', contractDate: '2026-01-10', currency: 'RUB' }
                : null,
    };
    const numbering = {
        next: async () => {
            const [{ n }] = await db.query(`SELECT nextval('annex_number_seq')::text AS n`);
            return n;
        },
    };
    const documents = new ContractDocumentService(
        connection,
        edits as never,
        {} as never,
        renderer as never,
        numbering as never,
        {} as never,
        {} as never,
        createMemoryObjectStore(),
    );
    const annexes = new EquipmentAnnexService(connection, edits as never, documents, {
        forContracts: async () => state.blocks,
    } as never);
    const one: AnnexHarness['one'] = async (sql, params) => (await db.query(sql, params))[0];
    return {
        db,
        annexes,
        settlements: new EquipmentSettlementService(
            connection,
            edits as never,
            documents,
            annexes,
            numbering as never,
        ),
        apply: new EquipmentSettlementApplyService(connection, documents, edits as never),
        state,
        count: async () =>
            (await db.query(`SELECT count(*)::int AS count FROM contract_document`))[0].count,
        one,
        original: () => annexes.issue(ctx, '5', { equipmentDescription: 'Fridge', language: 'ru' }),
        reset: async () => {
            await db.query('DELETE FROM contract_document');
            Object.assign(state, { visible: true, blocks: [block], values: [] });
        },
        close: async () => {
            await db.destroy();
            await dropTestSchema(schema);
        },
    };
}
