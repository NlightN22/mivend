import { create, toBinary } from '@bufbuild/protobuf';
import type { MessageInitShape } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import {
    SettlementBalanceChangedSchema,
    SettlementDocumentChangedSchema,
    SettlementDocumentTypeChangedSchema,
} from '@nlightn22/event-contracts';
import {
    SettlementBalance,
    SettlementBalanceService,
    SettlementDocument,
    SettlementDocumentEntry,
    SettlementDocumentService,
    SettlementDocumentType,
    SettlementDocumentTypeService,
    SettlementOrderLink,
    SettlementPendingService,
    SettlementReferenceResolver,
    SettlementTurnoverDaily,
    SettlementTurnoverRollupService,
} from '@mivend/plugin-settlement';
import type { KafkaMessage } from 'kafkajs';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';

import { ContractStreamHandler } from '../../../handlers/contract.handler';
import { SettlementBalanceStreamHandler } from '../../../handlers/settlement-balance.handler';
import { SettlementDocumentStreamHandler } from '../../../handlers/settlement-document.handler';
import { SettlementDocumentTypeStreamHandler } from '../../../handlers/settlement-document-type.handler';
import { classifyInboundMessage } from '../../../kafka-inbound-message';
import { streamsOf } from '../../guarded-stream-families';

const { schema, extra } = testSchemaOptions('settlement_ingestion');
let dataSource: DataSource;
let documentHandler: SettlementDocumentStreamHandler;
let balanceHandler: SettlementBalanceStreamHandler;
let typeHandler: SettlementDocumentTypeStreamHandler;
let contractHandler: ContractStreamHandler;
const contractsByErpId = new Map<string, { id: number }>();

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [
            SettlementDocument,
            SettlementDocumentEntry,
            SettlementOrderLink,
            SettlementBalance,
            SettlementDocumentType,
            SettlementTurnoverDaily,
        ],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "order" (id serial primary key, state varchar,
            "customFieldsErporderid" varchar, "customFieldsUuid" varchar)`,
    );
    const connection = createTestConnection(dataSource);
    const counterpartyService = { findByErpId: async () => ({ id: 5 }) };
    const contractService = {
        findByErpId: async (_c: unknown, id: string) => contractsByErpId.get(id) ?? null,
        upsertActiveState: async (_c: unknown, id: string) => {
            contractsByErpId.set(id, { id: 77 });
        },
    };
    const resolver = new SettlementReferenceResolver(connection, {
        counterpartyIds: async (_c: unknown, ids: Iterable<string>) =>
            new Map([...ids].map(id => [id, '5'])),
        contractIds: async (_c: unknown, ids: Iterable<string>) =>
            new Map([...ids].filter(id => contractsByErpId.has(id)).map(id => [id, '77'])),
    } as never);
    const pending = new SettlementPendingService(connection);
    documentHandler = new SettlementDocumentStreamHandler(
        new SettlementDocumentService(
            connection,
            resolver,
            new SettlementTurnoverRollupService(connection),
            { publish: () => undefined } as never,
        ),
    );
    balanceHandler = new SettlementBalanceStreamHandler(
        new SettlementBalanceService(connection, resolver, { publish: () => undefined } as never),
    );
    typeHandler = new SettlementDocumentTypeStreamHandler(
        new SettlementDocumentTypeService(connection),
    );
    contractHandler = new ContractStreamHandler(
        contractService as never,
        counterpartyService as never,
        pending,
        { requestForContract: async () => undefined, drainSoon: () => undefined } as never,
        {
            replaceForContract: async () => undefined,
            markContractDeleted: async () => undefined,
        } as never,
        { codeOf: async () => null } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE settlement_document, settlement_turnover_daily, settlement_balance, settlement_document_type, "order" RESTART IDENTITY CASCADE',
    );
    contractsByErpId.clear();
});

const DOC_ID = '33333333-3333-4333-8333-333333333333';
const ENVELOPE = { eventId: '11111111-1111-4111-8111-111111111111', entityId: DOC_ID };

function decode<
    S extends
        | typeof SettlementDocumentChangedSchema
        | typeof SettlementBalanceChangedSchema
        | typeof SettlementDocumentTypeChangedSchema,
>(
    stream: 'settlement-document' | 'settlement-balance' | 'settlement-document-type',
    schemaDef: S,
    init: MessageInitShape<S>,
): Record<string, unknown> {
    const message = create(schemaDef, init);
    const classified = classifyInboundMessage(
        stream,
        schemaDef,
        {
            value: Buffer.from(toBinary(schemaDef, message)),
            offset: '1',
        } as unknown as KafkaMessage,
        0,
    );
    if (classified.kind !== 'enqueue') throw new Error('expected an enqueue');
    return classified.input.payload;
}

const documentPayload = (
    init: MessageInitShape<typeof SettlementDocumentChangedSchema> = {},
): Record<string, unknown> =>
    decode('settlement-document', SettlementDocumentChangedSchema, {
        ...ENVELOPE,
        version: '2026-10-01T10:00:00Z',
        documentType: 'Sale',
        documentTypeLabel: 'Sale',
        number: '15',
        date: timestampFromDate(new Date('2026-09-30T00:00:00Z')),
        entries: [
            {
                organizationId: 'org-1',
                counterpartyId: 'cp-1',
                contractId: 'ct-1',
                currency: 'RUB',
                amount: 3505.7,
                orderLinks: [{ orderId: 'o-1', amount: 3505.7 }],
            },
        ],
        ...init,
    });

const entries = (): Promise<SettlementDocumentEntry[]> =>
    dataSource.getRepository(SettlementDocumentEntry).find();

describe('settlement ingestion (decode -> handler -> real Postgres)', () => {
    it('stores a decoded document with minor-unit amounts; absent optionals stay absent', async () => {
        const outcome = await documentHandler.apply(ctx, DOC_ID, documentPayload());

        expect(outcome).toEqual({ kind: 'applied' });
        const [entry] = await entries();
        expect(entry).toMatchObject({ amountMinor: 350570, dueDate: null, counterpartyId: '5' });
        const [doc] = await dataSource.getRepository(SettlementDocument).find();
        expect(doc).toMatchObject({ isDeleted: false, isErpOwned: true });
        const [link] = await dataSource.getRepository(SettlementOrderLink).find();
        expect(link).toMatchObject({ orderErpId: 'o-1', orderUuid: null, orderId: null });
    });

    it('keeps the entry pending until the contract is imported, then attaches it', async () => {
        await documentHandler.apply(ctx, DOC_ID, documentPayload());
        expect((await entries())[0].contractId).toBeNull();

        await contractHandler.apply(ctx, 'ct-1', {
            name: 'Contract',
            counterpartyId: 'cp-1',
            isActive: true,
        });

        expect((await entries())[0].contractId).toBe('77');
    });

    it('redelivery of the same message is idempotent', async () => {
        const payload = documentPayload();

        await documentHandler.apply(ctx, DOC_ID, payload);
        const second = await documentHandler.apply(ctx, DOC_ID, payload);

        expect(second.kind).toBe('noop');
        expect(await entries()).toHaveLength(1);
    });

    it('a delivery older than the stored version changes nothing once the inbox floor row is gone (#414)', async () => {
        expect(streamsOf('settlement-document')).toEqual(['settlement-document']);
        await documentHandler.apply(
            ctx,
            DOC_ID,
            documentPayload({ version: '2026-10-02T10:00:00Z', number: '15' }),
        );

        const older = await documentHandler.apply(
            ctx,
            DOC_ID,
            documentPayload({ version: '2026-10-01T10:00:00Z', number: '99' }),
        );

        expect(older.kind).toBe('noop');
        const [doc] = await dataSource.getRepository(SettlementDocument).find();
        expect(doc.number).toBe('15');
    });

    it('a decoded tombstone voids the document', async () => {
        await documentHandler.apply(ctx, DOC_ID, documentPayload());

        await documentHandler.apply(
            ctx,
            DOC_ID,
            documentPayload({ version: '2026-10-02T10:00:00Z', isDeleted: true, entries: [] }),
        );

        const [doc] = await dataSource.getRepository(SettlementDocument).find();
        expect(doc.isDeleted).toBe(true);
    });

    it('a decoded live document with no entries replaces the stored entries and keeps the document', async () => {
        await documentHandler.apply(ctx, DOC_ID, documentPayload());

        const outcome = await documentHandler.apply(
            ctx,
            DOC_ID,
            documentPayload({ version: '2026-10-02T10:00:00Z', entries: [] }),
        );

        expect(outcome).toEqual({ kind: 'applied' });
        expect(await entries()).toHaveLength(0);
        const [doc] = await dataSource.getRepository(SettlementDocument).find();
        expect(doc).toMatchObject({ isDeleted: false, sourceVersion: '2026-10-02T10:00:00Z' });
    });

    it('stores a balance with a closing that disagrees with documents, and drops an older one', async () => {
        const key = 'org-1:cp-1:ct-1';
        const payload = (version: string, closing: number): Record<string, unknown> =>
            decode('settlement-balance', SettlementBalanceChangedSchema, {
                eventId: ENVELOPE.eventId,
                entityId: key,
                version,
                organizationId: 'org-1',
                counterpartyId: 'cp-1',
                contractId: 'ct-1',
                currency: 'RUB',
                openingDate: timestampFromDate(new Date('2026-01-01T00:00:00Z')),
                openingBalance: 100,
                closingBalance: closing,
            });

        await balanceHandler.apply(ctx, key, payload('2026-10-02T10:00:00Z', 0));
        const stale = await balanceHandler.apply(ctx, key, payload('2026-10-01T10:00:00Z', 999));

        expect(stale.kind).toBe('noop');
        const [balance] = await dataSource.getRepository(SettlementBalance).find();
        expect(balance).toMatchObject({ openingBalance: 10000, closingBalance: 0 });
    });

    it('stores a decoded document type reference; absent customer_visible stays hidden and a stale version is dropped', async () => {
        const payload = (
            version: string,
            init: MessageInitShape<typeof SettlementDocumentTypeChangedSchema> = {},
        ): Record<string, unknown> =>
            decode('settlement-document-type', SettlementDocumentTypeChangedSchema, {
                eventId: ENVELOPE.eventId,
                entityId: 'Sale',
                version,
                documentType: 'Sale',
                documentTypeLabel: 'Sale',
                category: 'sale',
                ...init,
            });

        expect(await typeHandler.apply(ctx, 'Sale', payload('2026-10-01T10:00:00Z'))).toEqual({
            kind: 'applied',
        });
        const stale = await typeHandler.apply(
            ctx,
            'Sale',
            payload('2026-09-01T10:00:00Z', { customerVisible: true }),
        );

        expect(stale.kind).toBe('noop');
        const rows = await dataSource.getRepository(SettlementDocumentType).find();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            customerVisible: false,
            category: 'sale',
            sortOrder: null,
        });
    });

    it('stores a customer-visible type with a sort order and re-applies idempotently', async () => {
        const payload = decode('settlement-document-type', SettlementDocumentTypeChangedSchema, {
            eventId: ENVELOPE.eventId,
            entityId: 'Bonus',
            version: '2026-10-01T10:00:00Z',
            documentType: 'Bonus',
            documentTypeLabel: 'Retro bonus accrual',
            category: 'bonus',
            customerVisible: true,
            sortOrder: 7,
        });

        await typeHandler.apply(ctx, 'Bonus', payload);
        await typeHandler.apply(ctx, 'Bonus', payload);

        const rows = await dataSource.getRepository(SettlementDocumentType).find();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            customerVisible: true,
            sortOrder: 7,
            label: 'Retro bonus accrual',
        });
    });
});
