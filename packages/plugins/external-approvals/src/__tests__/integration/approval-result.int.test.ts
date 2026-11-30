import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, EntityManager, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { handleResultMessage } from '../../approval-result.service';
import type { ResultMessage } from '../../approval-result.service';
import type { ClaimedRequest, OutcomePlan } from '../../outcome-plan';
import { planOutcome } from '../../outcome-plan';
import { SqlRequestOutbox } from '../../request-outbox.store';
import { SqlResultStore } from '../../sql-result-store';
import { approvalEvent } from '../fixtures/approval-event';

class CustomFields {
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', default: 'NOT_REQUIRED' })
    approvalState!: string;
    @Column({ name: 'customFieldsApprovalreason', type: 'text', nullable: true })
    approvalReason!: string | null;
    @Column({ name: 'customFieldsApprovaldetail', type: 'text', nullable: true })
    approvalDetail!: string | null;
}

@Entity('order')
class Order {
    @PrimaryGeneratedColumn() id!: number;
    @Column(() => CustomFields, { prefix: false }) customFields!: CustomFields;
}

@Entity('external_approval_request')
@Index(['orderUuid', 'approvalType', 'version'], { unique: true })
class ExternalApprovalRequest {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'varchar' }) approvalType!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'jsonb', default: {} }) requestBody!: Record<string, unknown>;
    @Column({ type: 'uuid' }) idempotencyKey!: string;
    @Column({ type: 'varchar', default: 'queued' }) status!: string;
    @Column({ type: 'varchar', nullable: true }) approvalId!: string | null;
    @Column({ type: 'int', nullable: true }) httpStatus!: number | null;
    @Column({ type: 'text', nullable: true }) lastError!: string | null;
    @Column({ type: 'int', default: 0 }) retryCount!: number;
    @Column({ type: 'timestamptz', nullable: true }) nextRetryAt!: Date | null;
    @Column({ type: 'timestamptz', nullable: true }) firstFailedAt!: Date | null;
    @Column({ type: 'timestamptz', nullable: true }) sentAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) outcome!: string | null;
    @Column({ type: 'text', nullable: true }) outcomeReason!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) completedAt!: Date | null;
    @Column({ type: 'timestamp', default: () => 'now()' }) updatedAt!: Date;
    @Column({ type: 'uuid', nullable: true }) cancelKey!: string | null;
    @Column({ type: 'text', nullable: true }) cancelReason!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) cancelRequestedAt!: Date | null;
    @Column({ type: 'timestamptz', nullable: true }) cancelNextRetryAt!: Date | null;
    @Column({ type: 'int', default: 0 }) cancelRetryCount!: number;
    @Column({ type: 'text', nullable: true }) cancelError!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) cancelledAt!: Date | null;
}

@Entity('external_approval_result')
class ExternalApprovalResult {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Index({ unique: true }) @Column({ type: 'varchar' }) eventId!: string;
    @Column({ type: 'varchar' }) approvalId!: string;
    @Column({ type: 'uuid', nullable: true }) requestUuid!: string | null;
    @Column({ type: 'varchar' }) eventType!: string;
    @Column({ type: 'varchar' }) outcome!: string;
    @Column({ type: 'int', nullable: true }) entityVersion!: number | null;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'text', nullable: true }) reason!: string | null;
    @Column({ type: 'timestamptz' }) receivedAt!: Date;
}

const mirrors: Record<string, unknown> = { Order, ExternalApprovalRequest, ExternalApprovalResult };
const { schema, extra } = testSchemaOptions('external_approvals_result');
let dataSource: DataSource;
let connection: unknown;
let store: SqlResultStore;
const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };

interface Seed {
    orderId: number;
    orderUuid: string;
    approvalId: string;
    key: string;
}

async function seed(
    version = 1,
    status = 'accepted',
    orderState = 'AWAITING_APPROVAL',
): Promise<Seed> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsApprovalstate") VALUES ($1) RETURNING id`,
        [orderState],
    );
    const s = { orderId: id, orderUuid: randomUUID(), approvalId: randomUUID(), key: randomUUID() };
    await addRequest(s, version, status, status === 'sent' ? null : s.approvalId);
    return s;
}

async function addRequest(
    s: Seed,
    version: number,
    status: string,
    approvalId: string | null,
): Promise<void> {
    await dataSource.query(
        `INSERT INTO external_approval_request (uuid, "orderId", "orderUuid", "approvalType", version, "idempotencyKey", status, "approvalId")
         VALUES ($1, $2, $3, 'credit.limit-exceeded', $4, $5, $6, $7)`,
        [
            randomUUID(),
            s.orderId,
            s.orderUuid,
            version,
            version === 1 ? s.key : randomUUID(),
            status,
            approvalId,
        ],
    );
}

const message = (
    s: Seed,
    over: Parameters<typeof approvalEvent>[0] = {},
    offset = '1',
): ResultMessage => ({
    value: JSON.stringify(
        approvalEvent({
            entityId: s.orderUuid,
            causationId: s.key,
            payload: { approvalId: s.approvalId },
            ...over,
        }),
    ),
    key: s.approvalId,
    partition: 0,
    offset,
});

function senderAnswer(s: Seed): [ClaimedRequest, OutcomePlan] {
    const claimed = {
        id: 1,
        orderId: s.orderId,
        orderUuid: s.orderUuid,
        idempotencyKey: s.key,
        requestBody: {},
        retryCount: 0,
        firstFailedAt: null,
    };
    return [
        claimed,
        planOutcome(claimed, { kind: 'accepted', approvalId: s.approvalId }, new Date()),
    ];
}

const handle = (m: ResultMessage) => handleResultMessage(store, bus as never, ctx, m);
const results = (): Promise<Array<{ status: string }>> =>
    dataSource.query(`SELECT status FROM external_approval_result ORDER BY id`);
const orderState = async (s: Seed): Promise<string> =>
    (
        await dataSource.query(`SELECT "customFieldsApprovalstate" s FROM "order" WHERE id=$1`, [
            s.orderId,
        ])
    )[0].s;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, ExternalApprovalRequest, ExternalApprovalResult],
        synchronize: true,
    });
    await dataSource.initialize();
    const managerOf = (c: RequestContext): EntityManager | undefined =>
        (c as unknown as { __manager?: EntityManager }).__manager;
    connection = {
        withTransaction: async (
            c: RequestContext,
            work: (x: RequestContext) => Promise<unknown>,
        ) =>
            managerOf(c)
                ? work(c)
                : dataSource.transaction(manager =>
                      work({ ...c, __manager: manager } as unknown as RequestContext),
                  ),
        getRepository: (c: RequestContext, entity: unknown) => {
            const manager = managerOf(c) ?? dataSource.manager;
            return typeof entity === 'string'
                ? { query: manager.query.bind(manager) }
                : manager.getRepository(mirrors[(entity as { name: string }).name] as never);
        },
    };
    store = new SqlResultStore(connection as never, []);
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    bus.publish.mockClear();
    await dataSource.query(
        'TRUNCATE "order", external_approval_request, external_approval_result RESTART IDENTITY',
    );
});

describe('approval result consumer on Postgres', () => {
    it('a redelivery of the same eventId has one effect', async () => {
        const s = await seed();
        const m = message(s);
        expect(await handle(m)).toBe('applied');
        expect(await handle({ ...m, offset: '2' })).toBe('duplicate');
        expect(await results()).toEqual([{ status: 'applied' }]);
        expect(await orderState(s)).toBe('APPROVED');
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('concurrent redelivery of one event has one effect', async () => {
        const s = await seed();
        const m = message(s);
        const outcomes = await Promise.all(
            Array.from({ length: 6 }, (_, i) => handle({ ...m, offset: String(i) })),
        );
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(await results()).toHaveLength(1);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('refuses a result for an older version once a newer request exists', async () => {
        const s = await seed();
        await addRequest(s, 2, 'accepted', randomUUID());
        expect(await handle(message(s))).toBe('stale');
        expect(await orderState(s)).toBe('AWAITING_APPROVAL');
        const [request] = await dataSource.query(
            `SELECT status FROM external_approval_request WHERE version = 1`,
        );
        expect(request.status).toBe('accepted');
        expect(await results()).toEqual([{ status: 'stale' }]);
    });

    it('two concurrent results for the same approval apply exactly one', async () => {
        const s = await seed();
        const outcomes = await Promise.all([
            handle(message(s, { payload: { outcome: 'approved' } })),
            handle(message(s, { payload: { outcome: 'rejected' } }, '2')),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(await results()).toHaveLength(2);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('stores an approval that is not ours as foreign and garbage as a rejected row', async () => {
        const s = await seed();
        await handle(message({ ...s, approvalId: 'unknown-id', key: 'unknown-key' }));
        await handle({ value: '{broken', key: null, partition: 1, offset: '9' });
        expect((await results()).map(r => r.status)).toEqual(['foreign', 'rejected']);
        expect(await orderState(s)).toBe('AWAITING_APPROVAL');
    });

    it('a result arriving before the sender recorded its answer wins and the sender write is a no-op', async () => {
        const s = await seed(1, 'sent');
        expect(await handle(message(s))).toBe('applied');
        const outbox = new SqlRequestOutbox(connection as never);
        const [claimed, plan] = senderAnswer(s);
        await outbox.record(ctx, claimed, plan);
        const [request] = await dataSource.query(
            `SELECT status, outcome, "approvalId" FROM external_approval_request`,
        );
        expect(request).toEqual({
            status: 'completed',
            outcome: 'approved',
            approvalId: s.approvalId,
        });
        expect(await orderState(s)).toBe('APPROVED');
    });

    it('the sender and the consumer racing never lose each other update', async () => {
        const s = await seed(1, 'sent');
        const outbox = new SqlRequestOutbox(connection as never);
        const [claimed, plan] = senderAnswer(s);
        await Promise.all([handle(message(s)), outbox.record(ctx, claimed, plan)]);
        const [request] = await dataSource.query(
            `SELECT status, outcome FROM external_approval_request`,
        );
        expect(request).toEqual({ status: 'completed', outcome: 'approved' });
        expect(await orderState(s)).toBe('APPROVED');
    });
});
