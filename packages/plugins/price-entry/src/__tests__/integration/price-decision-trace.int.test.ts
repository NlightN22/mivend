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
import { PriceDecisionTraceReadService } from '../../price-decision-trace-read.service';
import { PriceDecisionTraceService } from '../../price-decision-trace.service';
import type { OrderLineTrace } from '../../order-discount.service';
import type { TraceCandidate } from '../../price-trace';

// VendureEntity's primary column needs a bootstrapped EntityIdStrategy; a bare DataSource has none.
@Entity('price_decision_trace')
@Index(['orderUuid', 'confirmationNo', 'orderLineId'], { unique: true })
class TestTrace {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'int' }) confirmationNo!: number;
    @Column({ type: 'varchar', length: 64 }) orderHash!: string;
    @Column({ type: 'int' }) orderLineId!: number;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar', nullable: true }) ruleId!: string | null;
    @Column({ type: 'varchar', nullable: true }) ruleVersion!: string | null;
    @Column({ type: 'varchar', nullable: true }) setterErpId!: string | null;
    @Column({ type: 'varchar', nullable: true }) priceTypeCode!: string | null;
    @Column({ type: 'int' }) basePrice!: number;
    @Column({ type: 'double precision', nullable: true }) percent!: number | null;
    @Column({ type: 'int' }) unitPrice!: number;
    @Column({ type: 'int' }) storedUnitPrice!: number;
    @Column({ type: 'int' }) quantity!: number;
    @Column({ type: 'int' }) unitAmount!: number;
    @Column({ type: 'int', default: 0 }) orderDiscountShare!: number;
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

type FakeLine = Record<string, unknown>;
let dataSource: DataSource;
let service: PriceDecisionTraceService;
let reader: PriceDecisionTraceReadService;
let traces: Map<string, OrderLineTrace>;
let order: {
    id: number;
    customerId: number;
    customFields: { uuid: string };
    lines: FakeLine[];
};

const candidate = (overrides: Partial<TraceCandidate> = {}): TraceCandidate => ({
    kind: 'ladder',
    ruleId: 'rule-1',
    ruleVersion: 'v1',
    percent: 10,
    applicable: true,
    reason: 'won',
    ...overrides,
});

function lineTrace(winner: TraceCandidate, losers: TraceCandidate[] = []): OrderLineTrace {
    const customerPrice = Math.round(1000 * (1 - winner.percent / 100));
    return {
        priceTypeCode: 'price-type-wholesale',
        basePrice: 1000,
        percent: winner.percent,
        customerPrice,
        orderDiscountShare: (1000 - customerPrice) * 2,
        winner,
        candidates: [winner, ...losers],
        truncated: false,
    };
}

const orderLine = (id: number, price: number, extra: FakeLine = {}): FakeLine => ({
    id,
    quantity: 1,
    listPriceIncludesTax: false,
    proratedUnitPrice: price,
    customFields: {},
    ...extra,
});

const rows = (): Promise<TestTrace[]> =>
    dataSource.getRepository(TestTrace).find({ order: { id: 'ASC' } });
const sets = async (): Promise<number[]> => [...new Set((await rows()).map(r => r.confirmationNo))];

function decide(percent: number, ruleVersion: string): void {
    traces = new Map([
        ['1', lineTrace(candidate({ percent, ruleVersion }))],
        ['2', lineTrace(candidate({ kind: 'promo', ruleId: 'promo-1', percent: 20 }))],
    ]);
    order.lines = [orderLine(1, 1000 - percent * 10, { quantity: 2 }), orderLine(2, 800)];
}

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
    const connection = mapEntity(createTestConnection(dataSource));
    const orders = { findOne: async () => order } as never;
    service = new PriceDecisionTraceService(
        connection,
        orders,
        { traceFor: async () => traces } as never,
        { forOrder: async () => [] } as never,
    );
    reader = new PriceDecisionTraceReadService(connection, orders);
});

beforeEach(async () => {
    await dataSource.getRepository(TestTrace).clear();
    order = { id: 41, customerId: 5, customFields: { uuid: ORDER_UUID }, lines: [] };
    decide(10, 'v1');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('PriceDecisionTraceService (integration, real Postgres)', () => {
    it('stores set 1 with one row per priced line: winner, base, both prices, losing candidates', async () => {
        traces.get('1')!.candidates.push(
            candidate({
                ruleId: 'tier',
                percent: 15,
                applicable: false,
                reason: 'threshold-not-reached',
            }),
        );
        await service.capture(ctx, 41);

        const stored = await rows();
        expect(stored).toHaveLength(2);
        expect(stored[0]).toMatchObject({
            orderId: 41,
            orderUuid: ORDER_UUID,
            confirmationNo: 1,
            orderLineId: 1,
            kind: 'ladder',
            ruleId: 'rule-1',
            ruleVersion: 'v1',
            basePrice: 1000,
            percent: 10,
            unitPrice: 900,
            storedUnitPrice: 900,
            unitAmount: 100,
            orderDiscountShare: 200,
            quantity: 2,
        });
        expect(stored[0].candidates.map(c => [c.ruleId, c.reason])).toEqual([
            ['rule-1', 'won'],
            ['tier', 'threshold-not-reached'],
        ]);
    });

    it('records a stored price that differs from the computed one', async () => {
        order.lines = [orderLine(1, 950, { quantity: 2 }), orderLine(2, 800)];
        await service.capture(ctx, 41);
        const [first] = await rows();
        expect([first.unitPrice, first.storedUnitPrice]).toEqual([900, 950]);
    });

    it('confirming twice with the same decision leaves one set', async () => {
        await service.capture(ctx, 41);
        const first = (await rows()).map(r => r.uuid);
        await service.capture(ctx, 41);
        expect((await rows()).map(r => r.uuid)).toEqual(first);
    });

    it('A, B, A gives three sets and the third is the newest; old sets never change', async () => {
        await service.capture(ctx, 41);
        const setOne = await rows();
        decide(3, 'v2');
        await service.capture(ctx, 41);
        decide(10, 'v1');
        await service.capture(ctx, 41);

        expect(await sets()).toEqual([1, 2, 3]);
        expect((await rows()).slice(0, 2)).toEqual(setOne);
        const newest = await reader.forOrder(ctx, 41, false);
        expect(newest.map(v => [v.row.confirmationNo, v.isCurrentSet])).toEqual([
            [3, true],
            [3, true],
        ]);
        const all = await reader.forOrder(ctx, 41, true);
        expect(all.map(v => [v.row.confirmationNo, v.isCurrentSet])).toEqual([
            [1, false],
            [1, false],
            [2, false],
            [2, false],
            [3, true],
            [3, true],
        ]);
    });

    it('concurrent confirmations of the same decision produce one set, of different ones a gap-free numbering', async () => {
        for (let round = 0; round < 5; round++) {
            await dataSource.getRepository(TestTrace).clear();
            await Promise.all(Array.from({ length: 6 }, () => service.capture(ctx, 41)));
            expect(await rows()).toHaveLength(2);
        }
        await dataSource.getRepository(TestTrace).clear();
        await Promise.all(
            Array.from({ length: 6 }, (_, i) => {
                decide(5 + i, `v${i}`);
                return service.capture(ctx, 41);
            }),
        );
        const numbers = await sets();
        expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    });

    it('stores nothing when no line was priced, and reads nothing back', async () => {
        traces = new Map();
        await service.capture(ctx, 41);
        expect(await rows()).toHaveLength(0);
        expect(await reader.forOrder(ctx, 41, false)).toEqual([]);
    });

    it('flags a line whose price changed after confirmation, and the set with it', async () => {
        await service.capture(ctx, 41);
        let [a, b] = await reader.forOrder(ctx, 41, false);
        expect([a.matchesCurrentPrice, b.matchesCurrentPrice]).toEqual([true, true]);
        expect(a.setMatchesCurrentPrices).toBe(true);

        order.lines = [orderLine(1, 950, { quantity: 2 }), orderLine(2, 800)];
        [a, b] = await reader.forOrder(ctx, 41, false);
        expect([a.matchesCurrentPrice, b.matchesCurrentPrice]).toEqual([false, true]);
        expect([a.setMatchesCurrentPrices, b.setMatchesCurrentPrices]).toEqual([false, false]);
    });

    it('does not call a set current when a line was added after confirmation', async () => {
        await service.capture(ctx, 41);
        order.lines = [...order.lines, orderLine(3, 100)];
        const [first] = await reader.forOrder(ctx, 41, false);
        expect(first.matchesCurrentPrice).toBe(true);
        expect(first.setMatchesCurrentPrices).toBe(false);
    });

    it('keeps a manual price as the fixed code with the setter in its own column', async () => {
        order.lines = [
            orderLine(1, 700, {
                customFields: { manualUnitPrice: 700, manualPriceSetterErpId: 'emp-9' },
            }),
            orderLine(2, 800),
        ];
        const manualService = new PriceDecisionTraceService(
            mapEntity(createTestConnection(dataSource)),
            { findOne: async () => order } as never,
            { traceFor: async () => traces } as never,
            {
                forOrder: async () => [
                    { lineId: '1', reference: 1000, effective: 700, percent: 30, manual: true },
                ],
            } as never,
        );
        await manualService.capture(ctx, 41);
        const [first] = await rows();
        expect(first).toMatchObject({
            kind: 'manual',
            ruleId: 'manual-price',
            setterErpId: 'emp-9',
            basePrice: 1000,
            unitPrice: 700,
        });
    });
});
