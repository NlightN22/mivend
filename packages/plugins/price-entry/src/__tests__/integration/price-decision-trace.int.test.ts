import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    Column,
    CreateDateColumn,
    DataSource,
    Entity,
    Index,
    PrimaryGeneratedColumn,
} from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { PriceDecisionTrace } from '../../price-decision-trace.entity';
import { PriceDecisionTraceService } from '../../price-decision-trace.service';
import type { LineTrace, TraceCandidate } from '../../price-trace';

// VendureEntity's primary column needs a bootstrapped EntityIdStrategy; a bare DataSource has none.
@Entity('price_decision_trace')
@Index(['orderUuid', 'orderVersion', 'orderLineId'], { unique: true })
class TestTrace {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'varchar', length: 64 }) orderVersion!: string;
    @Column({ type: 'int' }) orderLineId!: number;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar', nullable: true }) ruleId!: string | null;
    @Column({ type: 'varchar', nullable: true }) ruleVersion!: string | null;
    @Column({ type: 'varchar', nullable: true }) priceTypeCode!: string | null;
    @Column({ type: 'int' }) basePrice!: number;
    @Column({ type: 'double precision', nullable: true }) percent!: number | null;
    @Column({ type: 'int' }) unitPrice!: number;
    @Column({ type: 'int' }) quantity!: number;
    @Column({ type: 'int' }) unitAmount!: number;
    @Column({ type: 'jsonb' }) candidates!: TraceCandidate[];
    @Column({ type: 'boolean', default: false }) candidatesTruncated!: boolean;
}

function mapEntity(base: TransactionalConnection): TransactionalConnection {
    return {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (ctx: never, entity: unknown) =>
            base.getRepository(
                ctx,
                entity === PriceDecisionTrace ? (TestTrace as never) : (entity as never),
            ),
    } as unknown as TransactionalConnection;
}

const { schema, extra } = testSchemaOptions('price_entry_decision_trace');
const ctx = testRequestContext;
const ORDER_UUID = randomUUID();

let dataSource: DataSource;
let service: PriceDecisionTraceService;
let traces: Map<string, LineTrace>;
let order: { id: number; customFields: { uuid: string }; lines: Array<Record<string, unknown>> };

const candidate = (overrides: Partial<TraceCandidate> = {}): TraceCandidate => ({
    kind: 'ladder',
    ruleId: 'rule-1',
    ruleVersion: 'v1',
    percent: 10,
    applicable: true,
    reason: 'won',
    ...overrides,
});

function lineTrace(winner: TraceCandidate, losers: TraceCandidate[] = []): LineTrace {
    const customerPrice = Math.round(1000 * (1 - winner.percent / 100));
    return {
        priceTypeCode: 'price-type-wholesale',
        basePrice: 1000,
        percent: winner.percent,
        customerPrice,
        winner,
        candidates: [winner, ...losers],
        truncated: false,
    };
}

const rows = (): Promise<TestTrace[]> =>
    dataSource.getRepository(TestTrace).find({ order: { id: 'ASC' } });

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestTrace],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new PriceDecisionTraceService(
        mapEntity(createTestConnection(dataSource)),
        { findOne: async () => order } as never,
        { traceFor: async () => traces } as never,
        { forOrder: async () => [] } as never,
    );
});

beforeEach(async () => {
    await dataSource.getRepository(TestTrace).clear();
    order = {
        id: 41,
        customFields: { uuid: ORDER_UUID },
        lines: [
            { id: 1, quantity: 2, customFields: {} },
            { id: 2, quantity: 1, customFields: {} },
        ],
    };
    const lost = candidate({
        ruleId: 'tier',
        percent: 15,
        applicable: false,
        reason: 'threshold-not-reached',
    });
    traces = new Map([
        ['1', lineTrace(candidate(), [lost])],
        ['2', lineTrace(candidate({ kind: 'promo', ruleId: 'promo-1', percent: 20 }))],
    ]);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('PriceDecisionTraceService (integration, real Postgres)', () => {
    it('stores one row per priced line with the winner, the base, the amounts and the losing candidates', async () => {
        await service.capture(ctx, 41);

        const stored = await rows();
        expect(stored).toHaveLength(2);
        expect(stored[0]).toMatchObject({
            orderId: 41,
            orderUuid: ORDER_UUID,
            orderLineId: 1,
            kind: 'ladder',
            ruleId: 'rule-1',
            ruleVersion: 'v1',
            basePrice: 1000,
            percent: 10,
            unitPrice: 900,
            unitAmount: 100,
            quantity: 2,
        });
        expect(stored[0].candidates.map(c => [c.ruleId, c.reason])).toEqual([
            ['rule-1', 'won'],
            ['tier', 'threshold-not-reached'],
        ]);
        expect(stored[1]).toMatchObject({ kind: 'promo', ruleId: 'promo-1', unitPrice: 800 });
    });

    it('confirming twice leaves one row set', async () => {
        await service.capture(ctx, 41);
        const first = (await rows()).map(r => [r.uuid, r.orderVersion]);
        await service.capture(ctx, 41);

        expect((await rows()).map(r => [r.uuid, r.orderVersion])).toEqual(first);
    });

    it('keeps the confirmed trace when the rule changes afterwards, and a later changed decision is a new version beside it', async () => {
        await service.capture(ctx, 41);
        const confirmed = await rows();

        traces = new Map([['1', lineTrace(candidate({ percent: 3, ruleVersion: 'v2' }))]]);
        expect(await rows()).toEqual(confirmed);

        await service.capture(ctx, 41);
        const after = await rows();
        expect(after.slice(0, 2)).toEqual(confirmed);
        expect(after).toHaveLength(3);
        expect(after[2]).toMatchObject({ orderLineId: 1, ruleVersion: 'v2', unitPrice: 970 });
        expect(after[2].orderVersion).not.toBe(confirmed[0].orderVersion);
    });

    it('concurrent confirmations of the same order produce one row set', async () => {
        for (let round = 0; round < 5; round++) {
            await dataSource.getRepository(TestTrace).clear();
            await Promise.all(Array.from({ length: 6 }, () => service.capture(ctx, 41)));
            expect(await rows()).toHaveLength(2);
        }
    });

    it('stores nothing when no line was priced, and reads rows back per order', async () => {
        traces = new Map();
        await service.capture(ctx, 41);
        expect(await rows()).toHaveLength(0);

        traces = new Map([['1', lineTrace(candidate())]]);
        await service.capture(ctx, 41);
        expect(await service.forOrder(ctx, 41)).toHaveLength(1);
        expect(await service.forOrder(ctx, 99)).toHaveLength(0);
    });
});
