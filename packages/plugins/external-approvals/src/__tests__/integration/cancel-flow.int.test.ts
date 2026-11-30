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
import { ApprovalCancelService } from '../../approval-cancel.service';
import { planCancel } from '../../cancel-plan';
import { SqlRequestCancelStore } from '../../request-cancel.store';
import { SqlOrderFlowStore } from '../../order-flow.store';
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
const { schema, extra } = testSchemaOptions('external_approvals_cancel');
let dataSource: DataSource;
let connection: unknown;
let store: SqlResultStore;
const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };

interface Seed {
    orderId: number;
    orderUuid: string;
    approvalId: string | null;
    key: string;
}

let cancelStore: SqlRequestCancelStore;
let cancel: ApprovalCancelService;

async function seed(status: string, approvalId: string | null = randomUUID()): Promise<Seed> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsApprovalstate") VALUES ('AWAITING_APPROVAL') RETURNING id`,
    );
    const s = { orderId: id, orderUuid: randomUUID(), approvalId, key: randomUUID() };
    await dataSource.query(
        `INSERT INTO external_approval_request (uuid, "orderId", "orderUuid", "approvalType", version, "idempotencyKey", status, "approvalId", "nextRetryAt")
         VALUES ($1, $2, $3, 'credit.limit-exceeded', 1, $4, $5, $6, now() - interval '1 minute')`,
        [randomUUID(), id, s.orderUuid, s.key, status, approvalId],
    );
    return s;
}

const mark = (s: Seed): Promise<void> =>
    new SqlOrderFlowStore(connection as never).inLock(ctx, s.orderId, tx =>
        cancel.cancelOpen(tx, s.orderId, 'The order was cancelled'),
    );
const row = async (s: Seed): Promise<Record<string, unknown>> =>
    (
        await dataSource.query(`SELECT * FROM external_approval_request WHERE "orderId"=$1`, [
            s.orderId,
        ])
    )[0];
const orderState = async (s: Seed): Promise<string> =>
    (
        await dataSource.query(`SELECT "customFieldsApprovalstate" s FROM "order" WHERE id=$1`, [
            s.orderId,
        ])
    )[0].s;
const claim = (): ReturnType<SqlRequestCancelStore['claimDue']> =>
    cancelStore.claimDue(ctx, new Date(), 10, 60_000);
const resultMessage = (s: Seed, over: Parameters<typeof approvalEvent>[0]): ResultMessage => ({
    value: JSON.stringify(
        approvalEvent({
            entityId: s.orderUuid,
            causationId: s.key,
            ...over,
            payload: { approvalId: s.approvalId!, ...over?.payload },
        }),
    ),
    key: s.approvalId,
    partition: 0,
    offset: '1',
});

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
    cancelStore = new SqlRequestCancelStore(connection as never);
    cancel = new ApprovalCancelService(cancelStore);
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

describe('cancel intent and sender on Postgres', () => {
    it('a queued request ends locally with no call, a sent one keeps the intent', async () => {
        const queued = await seed('queued', null);
        await mark(queued);
        expect(await row(queued)).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        expect((await row(queued)).cancelledAt).not.toBeNull();
        const accepted = await seed('accepted');
        await mark(accepted);
        expect(await row(accepted)).toMatchObject({ status: 'accepted', outcome: null });
        expect((await row(accepted)).cancelKey).not.toBeNull();
        expect((await row(accepted)).cancelledAt).toBeNull();
    });

    it('marking twice keeps the first key and a completed request is untouched', async () => {
        const s = await seed('accepted');
        await mark(s);
        const first = (await row(s)).cancelKey;
        await mark(s);
        expect((await row(s)).cancelKey).toBe(first);
        const done = await seed('completed');
        await mark(done);
        expect((await row(done)).cancelKey).toBeNull();
    });

    it('claims only accepted requests with an approval id, and two claims never share a row', async () => {
        const a = await seed('accepted');
        const b = await seed('accepted');
        const noId = await seed('accepted', null);
        for (const s of [a, b, noId]) await mark(s);
        const [x, y] = await Promise.all([claim(), claim()]);
        const ids = [...x, ...y].map(r => r.orderId).sort();
        expect(ids).toEqual([a.orderId, b.orderId].sort());
        expect(await claim()).toEqual([]);
    });

    it('a sent request that never got an approval id ends locally once its lease is over', async () => {
        const s = await seed('sent', null);
        await mark(s);
        await claim();
        expect(await row(s)).toMatchObject({ status: 'completed', outcome: 'cancelled' });
    });

    it('records done, finished elsewhere and retry', async () => {
        const [done, finished, retry] = [
            await seed('accepted'),
            await seed('accepted'),
            await seed('accepted'),
        ];
        for (const s of [done, finished, retry]) await mark(s);
        const claimed = await claim();
        const of = (s: Seed): (typeof claimed)[number] =>
            claimed.find(r => r.orderId === s.orderId)!;
        const now = new Date();
        await cancelStore.record(ctx, of(done), planCancel(of(done), { kind: 'cancelled' }, now));
        await cancelStore.record(
            ctx,
            of(finished),
            planCancel(of(finished), { kind: 'finished', outcome: 'approved' }, now),
        );
        await cancelStore.record(
            ctx,
            of(retry),
            planCancel(of(retry), { kind: 'retry', httpStatus: 503, error: 'HTTP 503' }, now),
        );
        expect(await row(done)).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        expect(await row(finished)).toMatchObject({
            status: 'accepted',
            cancelError: 'already finished: approved',
        });
        expect((await row(finished)).cancelledAt).not.toBeNull();
        expect(await row(retry)).toMatchObject({ status: 'accepted', cancelRetryCount: 1 });
        expect((await row(retry)).cancelledAt).toBeNull();
    });

    it('the result event for our own cancel keeps the order state and completes the request', async () => {
        const s = await seed('accepted');
        await mark(s);
        await dataSource.query(
            `UPDATE "order" SET "customFieldsApprovalstate"='NOT_REQUIRED' WHERE id=$1`,
            [s.orderId],
        );
        const key = (await row(s)).cancelKey as string;
        const m = resultMessage(s, {
            eventType: 'approval.cancelled',
            causationId: key,
            payload: { outcome: 'cancelled', decisions: [] },
        });
        expect(await handleResultMessage(store, bus as never, ctx, m)).toBe('applied');
        expect(await row(s)).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        expect(await orderState(s)).toBe('NOT_REQUIRED');
        expect(bus.publish).not.toHaveBeenCalled();
    });

    it('edit-driven cancel racing a result leaves one consistent end state', async () => {
        for (let i = 0; i < 10; i++) {
            const s = await seed('accepted');
            await Promise.all([
                mark(s),
                handleResultMessage(store, bus as never, ctx, resultMessage(s, {})),
            ]);
            const r = await row(s);
            if (r.status === 'completed') {
                expect(r.outcome).toBe('approved');
                expect(await orderState(s)).toBe('APPROVED');
            } else {
                expect(r.status).toBe('accepted');
                expect((await row(s)).cancelKey).not.toBeNull();
            }
            await dataSource.query('TRUNCATE "order", external_approval_request RESTART IDENTITY');
        }
    });

    it('a late result for a withdrawn request is recorded as stale and not applied', async () => {
        const s = await seed('accepted');
        await mark(s);
        const message = resultMessage(s, {
            eventType: 'approval.completed',
            payload: { outcome: 'rejected' },
        });
        expect(await handleResultMessage(store, bus as never, ctx, message)).toBe('stale');
        expect(await row(s)).toMatchObject({ status: 'accepted', outcome: null });
        expect(await orderState(s)).toBe('AWAITING_APPROVAL');
        expect(bus.publish).not.toHaveBeenCalled();
    });

    it('a request that ended locally without an approval id: a late result is stale', async () => {
        const s = await seed('sent', null);
        await mark(s);
        await claim();
        expect(await row(s)).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        const late = resultMessage({ ...s, approvalId: randomUUID() }, {});
        expect(await handleResultMessage(store, bus as never, ctx, late)).toBe('stale');
        expect(await orderState(s)).toBe('AWAITING_APPROVAL');
    });

    it('a cancelled request is out of the aggregate so a later result of another kind is not held', async () => {
        const s = await seed('accepted');
        await mark(s);
        const latest = await store.inOrderLock(ctx, s.orderId, tx => tx.latestRequests(s.orderId));
        expect(latest).toEqual([]);
    });
});
