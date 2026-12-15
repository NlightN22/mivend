import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import { Contract, Counterparty } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ContractCommandBuilder } from '../../../contract-command.builder';
import { CurrencyResolver } from '../../../currency-resolver.service';
import { CurrencyRecord } from '../../../entities/currency-record.entity';
import { TestContract } from './contract-table.fixture';
import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import { IntegrationOutboxProcessorService } from '../../../integration-outbox-processor.service';
import { IntegrationOutboxService } from '../../../integration-outbox.service';
import { OutboundGateway } from '../../../outbound-gateway';
import { VersionedEntityBuilders } from '../../../versioned-entity-builders';
import { VersionedEntityListener } from '../../../versioned-entity.listener';
import { VersionedEntityReconciler } from '../../../versioned-entity.reconciler';
import { testRequestContextService } from '../../test-request-context-service';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'int', default: 0 }) version!: number;
}

@Entity('trading_point')
class TestTradingPoint {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'int', default: 0 }) version!: number;
}

@Entity('currency_record')
class TestCurrency {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'varchar' }) entityId!: string;
    @Column({ type: 'varchar' }) code!: string;
}

const { schema, extra } = testSchemaOptions('erp_integration_contract_outbound');
const mirrors = new Map<unknown, unknown>([
    [Contract, TestContract],
    [Counterparty, TestCounterparty],
    [CurrencyRecord, TestCurrency],
]);
let dataSource: DataSource;
let listener: VersionedEntityListener;
let reconciler: VersionedEntityReconciler;
let processor: IntegrationOutboxProcessorService;
let uuid: string;
const publish = vi.fn();

const outbox = (): Promise<IntegrationOutboxEntry[]> =>
    dataSource.getRepository(IntegrationOutboxEntry).find({ order: { id: 'ASC' } });
const setVersion = (version: number, name = `Contract v${version}`): Promise<unknown> =>
    dataSource.getRepository(TestContract).update({ uuid }, { version, name });
const enqueue = (version: number): Promise<void> =>
    listener.enqueueVersion(testRequestContext, 'contract.changed', uuid, version);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [
            IntegrationOutboxEntry,
            TestCounterparty,
            TestContract,
            TestTradingPoint,
            TestCurrency,
        ],
        synchronize: true,
    });
    await dataSource.initialize();
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (mirrors.get(entity) ?? entity) as never),
    } as unknown as TransactionalConnection;
    const gateway = new OutboundGateway(connection, new IntegrationOutboxService(connection));
    listener = new VersionedEntityListener(
        {} as never,
        gateway,
        new VersionedEntityBuilders(
            {} as never,
            {} as never,
            new ContractCommandBuilder(connection, gateway, new CurrencyResolver(connection)),
        ),
        { instanceType: 'central' } as never,
    );
    reconciler = new VersionedEntityReconciler(connection, listener, testRequestContextService);
    processor = new IntegrationOutboxProcessorService(
        connection,
        { publish } as never,
        testRequestContextService,
    );
});

afterEach(async () => {
    publish.mockReset();
    await dataSource.query(
        `TRUNCATE "${schema}".integration_outbox, "${schema}".contract, "${schema}".trading_point, "${schema}".counterparty, "${schema}".currency_record RESTART IDENTITY CASCADE`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function seedContract(
    version: number,
    erpId: string | null = null,
    contractType = 'type-1',
): Promise<void> {
    const cp = await dataSource.getRepository(TestCounterparty).save({ erpId: 'erp-cp-1' });
    await dataSource.getRepository(TestCurrency).save({ entityId: 'cur-1', code: 'RUB' });
    const row = await dataSource.getRepository(TestContract).save({
        erpId,
        number: '0000042',
        version,
        counterpartyId: String(cp.id),
        organizationId: 'org-1',
        priceTypeId: 'pt-1',
        currency: 'RUB',
        name: `Contract v${version}`,
        contractKind: 'kind-1',
        paymentKind: 'bank',
        contractType,
        settlementMode: 'by-orders',
        contractDate: '2026-01-10',
    });
    uuid = row.uuid;
}

describe('contract outbound (integration, real Postgres)', () => {
    it('one change gives exactly one pending row carrying the full record', async () => {
        await seedContract(1);
        await enqueue(1);

        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ eventType: 'contract.changed', status: 'pending' });
        expect(rows[0].payload).toMatchObject({
            uuid,
            version: '1',
            contractSnapshot: {
                name: 'Contract v1',
                counterpartyId: 'erp-cp-1',
                currencyId: 'cur-1',
            },
        });
    });

    it('enqueuing the same version twice has one effect, concurrently as well', async () => {
        await seedContract(1);
        await Promise.all([enqueue(1), enqueue(1)]);
        await enqueue(1);

        expect(await outbox()).toHaveLength(1);
        await processor.processPendingBatch();
        await enqueue(1);
        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish.mock.calls[0][0]).toBe('contract.changed');
        expect((await outbox()).filter(r => r.status !== 'published')).toHaveLength(0);
    });

    it('publishes a contract of an equipment type once, carrying the type as stored', async () => {
        await seedContract(1, 'erp-contract-1', 'type-equipment');
        await enqueue(1);
        await processor.processPendingBatch();
        await enqueue(1);
        await processor.processPendingBatch();

        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish.mock.calls[0][1]).toMatchObject({
            uuid,
            contractSnapshot: { contractType: 'type-equipment' },
        });
    });

    it('a late event for an older version sends nothing new, the current record already queued', async () => {
        await seedContract(2);
        await enqueue(2);
        await enqueue(1);

        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].payload).toMatchObject({ version: '2' });
    });

    it('a newer version replaces an older one that is still waiting, so the older is never sent', async () => {
        await seedContract(1);
        await enqueue(1);
        await setVersion(2);
        await enqueue(2);

        expect((await outbox()).map(r => [r.payload.version, r.status])).toEqual([
            ['1', 'skipped'],
            ['2', 'pending'],
        ]);
        await processor.processPendingBatch();
        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish.mock.calls[0][1]).toMatchObject({ version: '2' });
    });

    it('after the older version was published, the newer one follows it', async () => {
        await seedContract(1);
        await enqueue(1);
        await processor.processPendingBatch();
        await setVersion(2);
        await enqueue(2);
        await processor.processPendingBatch();

        expect(publish.mock.calls.map(c => (c[1] as { version: string }).version)).toEqual([
            '1',
            '2',
        ]);
    });

    it('a contract that no longer exists is a recorded skip with the reason', async () => {
        await seedContract(1);
        await dataSource.getRepository(TestContract).delete({ uuid });
        await enqueue(1);

        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ status: 'skipped' });
        expect(rows[0].lastError).toContain('not found');
    });

    it('the reconciler re-drives a version that never reached the outbox, once', async () => {
        await seedContract(3, 'erp-contract-1');

        expect(await reconciler.sweep()).toBe(1);
        expect(await reconciler.sweep()).toBe(0);
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].payload).toMatchObject({ erpId: 'erp-contract-1', uuid, version: '3' });
    });

    it('a contract never changed by mivend (version 0) is not sent', async () => {
        await seedContract(0, 'erp-contract-1');

        expect(await reconciler.sweep()).toBe(0);
        expect(await outbox()).toHaveLength(0);
    });
});
