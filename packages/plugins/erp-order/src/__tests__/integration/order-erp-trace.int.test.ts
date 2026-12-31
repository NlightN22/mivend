import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import { Column, DataSource, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';

import { OrderErpTraceEntry } from '../../entities/order-erp-trace-entry.entity';
import { OrderErpTraceService } from '../../order-erp-trace.service';

// Plain stand-in for the VendureEntity-based entry (needs a bootstrapped id strategy), same table shape.
@Entity('order_erp_trace_entry')
@Index(['orderId', 'id'])
class TestErpTraceEntry {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'jsonb', nullable: true }) facts!: object | null;
    @Column({ type: 'timestamp' }) occurredAt!: Date;
    @Column({ type: 'timestamp', nullable: true }) dismissedAt!: Date | null;
    @Column({ type: 'int', nullable: true }) dismissedByAdministratorId!: number | null;
}

// Real Postgres: the order of ERP reversal entries, replays and concurrent states.
const options = testSchemaOptions('order_erp_trace');
const ctx = {} as RequestContext;
const FACTS = { statusCode: 'cancelled', posted: false, cancelledLines: 2, totalLines: 2 };
let dataSource: DataSource;
let trace: OrderErpTraceService;

beforeAll(async () => {
    await createTestSchema(options.schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        ...options,
        entities: [TestErpTraceEntry],
        synchronize: true,
    });
    await dataSource.initialize();
    const base = createTestConnection(dataSource, { lockScope: options.schema });
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(
                c,
                entity === OrderErpTraceEntry ? TestErpTraceEntry : (entity as never),
            ),
    } as unknown as TransactionalConnection;
    trace = new OrderErpTraceService(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(options.schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE order_erp_trace_entry RESTART IDENTITY');
});

const kinds = async (orderId: number): Promise<string[]> =>
    (await trace.list(ctx, orderId)).map(e => e.kind);

describe('ERP reversal trace', () => {
    it('stores the facts of an ERP cancel as one entry, and a replay adds none', async () => {
        const at = new Date('2027-01-05T07:44:00Z');
        expect(await trace.recordCancelled(ctx, 1, FACTS, at)).toBe(true);
        expect(await trace.recordCancelled(ctx, 1, FACTS, at)).toBe(false);
        const [entry] = await trace.list(ctx, 1);
        expect(entry).toMatchObject({ kind: 'cancelled', facts: FACTS, dismissedAt: null });
        expect(entry.occurredAt).toEqual(at);
    });

    it('writes one restored entry after an ERP cancel and raises the note once', async () => {
        await trace.recordCancelled(ctx, 1, FACTS, null);
        expect(await trace.recordRestored(ctx, 1, 'shipping', null)).toBe(true);
        expect(await trace.recordRestored(ctx, 1, 'shipping', null)).toBe(false);
        expect(await kinds(1)).toEqual(['cancelled', 'restored']);
        expect(OrderErpTraceService.noteActive(await trace.list(ctx, 1))).toBe(true);
    });

    it('writes nothing for an active status of an order the ERP never cancelled', async () => {
        expect(await trace.recordRestored(ctx, 1, 'shipping', null)).toBe(false);
        expect(await kinds(1)).toEqual([]);
    });

    it('traces a second ERP cancel after a restore as a new episode', async () => {
        await trace.recordCancelled(ctx, 1, FACTS, null);
        await trace.recordRestored(ctx, 1, 'shipping', null);
        await trace.recordCancelled(ctx, 1, FACTS, null);
        expect(await kinds(1)).toEqual(['cancelled', 'restored', 'cancelled']);
        expect(OrderErpTraceService.noteActive(await trace.list(ctx, 1))).toBe(false);
    });

    it('keeps the entries of two orders apart', async () => {
        await trace.recordCancelled(ctx, 1, FACTS, null);
        await trace.recordCancelled(ctx, 2, FACTS, null);
        await trace.recordRestored(ctx, 2, 'shipping', null);
        expect(await kinds(1)).toEqual(['cancelled']);
        expect(await kinds(2)).toEqual(['cancelled', 'restored']);
    });

    it('adds one entry when the same state arrives concurrently', async () => {
        await Promise.all(
            Array.from({ length: 8 }, () => trace.recordCancelled(ctx, 1, FACTS, null)),
        );
        expect(await kinds(1)).toEqual(['cancelled']);
        await Promise.all(
            Array.from({ length: 8 }, () => trace.recordRestored(ctx, 1, 'shipping', null)),
        );
        expect(await kinds(1)).toEqual(['cancelled', 'restored']);
    });

    it('lets one of two concurrent dismissals win and records who dismissed', async () => {
        await trace.recordCancelled(ctx, 1, FACTS, null);
        await trace.recordRestored(ctx, 1, 'shipping', null);
        const results = await Promise.all([trace.dismiss(ctx, 1, 7), trace.dismiss(ctx, 1, 8)]);
        expect(results.filter(Boolean)).toHaveLength(1);
        const last = (await trace.list(ctx, 1)).at(-1);
        expect(last?.dismissedAt).not.toBeNull();
        expect([7, 8]).toContain(last?.dismissedByAdministratorId);
        expect(OrderErpTraceService.noteActive(await trace.list(ctx, 1))).toBe(false);
    });

    it('has nothing to dismiss without an open note, and a restore after a dismissal is a new note', async () => {
        expect(await trace.dismiss(ctx, 1, 7)).toBe(false);
        await trace.recordCancelled(ctx, 1, FACTS, null);
        expect(await trace.dismiss(ctx, 1, 7)).toBe(false);
        await trace.recordRestored(ctx, 1, 'shipping', null);
        await trace.dismiss(ctx, 1, 7);
        await trace.recordCancelled(ctx, 1, FACTS, null);
        await trace.recordRestored(ctx, 1, 'shipping', null);
        expect(OrderErpTraceService.noteActive(await trace.list(ctx, 1))).toBe(true);
    });
});
