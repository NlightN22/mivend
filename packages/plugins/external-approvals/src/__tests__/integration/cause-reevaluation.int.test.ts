import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, EntityManager, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    withAggregateLock,
} from 'shared';

import { ApprovalCancelService } from '../../approval-cancel.service';
import { CREDIT_CAUSE_REMOVED_REASON } from '../../cause/credit-cause.adapter';
import type { CauseVerdict } from '../../cause/approval-cause-adapter';
import { ApprovalCauseReevaluationService } from '../../cause/approval-cause-reevaluation.service';
import { SqlOrderFlowStore } from '../../order-flow.store';
import { SqlRequestCancelStore } from '../../request-cancel.store';

class CustomFields {
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', default: 'NOT_REQUIRED' })
    approvalState!: string;
    @Column({ name: 'customFieldsApprovalreason', type: 'text', nullable: true })
    approvalReason!: string | null;
    @Column({ name: 'customFieldsApprovaldetail', type: 'text', nullable: true })
    approvalDetail!: string | null;
    @Column({ name: 'customFieldsReservationstate', type: 'varchar', default: 'NOT_REQUIRED' })
    reservationState!: string;
    @Column({ name: 'customFieldsErporderid', type: 'varchar', nullable: true })
    erpOrderId!: string | null;
}

@Entity('order')
class Order {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'ArrangingPayment' }) state!: string;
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

@Entity('payment')
class Payment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int', nullable: true }) orderId!: number | null;
    @Column({ type: 'varchar', default: 'Settled' }) state!: string;
    @Column({ type: 'text', default: '{}' }) metadata!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
}

const mirrors: Record<string, unknown> = { Order, ExternalApprovalRequest, Payment };
const { schema, extra } = testSchemaOptions('external_approvals_cause');
let dataSource: DataSource;
const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };
let verdict: CauseVerdict = { remains: true, causes: ['limit-exceeded'] };
let service: ApprovalCauseReevaluationService;
let lockedConnection: Parameters<typeof withAggregateLock>[0];

async function seed(status = 'accepted', approvalType = 'credit.limit-exceeded'): Promise<number> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsApprovalstate") VALUES ('AWAITING_APPROVAL') RETURNING id`,
    );
    await dataSource.query(
        `INSERT INTO external_approval_request (uuid, "orderId", "orderUuid", "approvalType", version, "idempotencyKey", status, "approvalId")
         VALUES ($1, $2, $3, $4, 1, $5, $6, $7)`,
        [randomUUID(), id, randomUUID(), approvalType, randomUUID(), status, randomUUID()],
    );
    return id;
}
const request = async (id: number): Promise<Record<string, unknown>> =>
    (await dataSource.query(`SELECT * FROM external_approval_request WHERE "orderId"=$1`, [id]))[0];
const orderState = async (id: number): Promise<string> =>
    (
        await dataSource.query(`SELECT "customFieldsApprovalstate" s FROM "order" WHERE id=$1`, [
            id,
        ])
    )[0].s;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, ExternalApprovalRequest, Payment],
        synchronize: true,
    });
    await dataSource.initialize();
    const managerOf = (c: RequestContext): EntityManager | undefined =>
        (c as unknown as { __manager?: EntityManager }).__manager;
    const connection = {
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
    lockedConnection = connection as never;
    service = new ApprovalCauseReevaluationService(
        connection as never,
        new SqlOrderFlowStore(connection as never),
        new ApprovalCancelService(new SqlRequestCancelStore(connection as never)),
        bus as never,
        { create: async () => ({}) } as never,
        [],
        [
            {
                approvalType: 'credit.limit-exceeded',
                cancelReason: CREDIT_CAUSE_REMOVED_REASON,
                evaluate: async c =>
                    withAggregateLock(
                        lockedConnection,
                        c,
                        'credit-exposure:7',
                        async () => verdict,
                    ),
            },
        ],
    );
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    bus.publish.mockClear();
    verdict = { remains: true, causes: ['limit-exceeded'] };
    await dataSource.query('TRUNCATE "order", external_approval_request, payment RESTART IDENTITY');
});

describe('cause re-evaluation of open approvals on Postgres', () => {
    it('never closes a request while the cause remains and reports which cause', async () => {
        const id = await seed();
        const result = await service.reevaluateOrder(ctx, id);
        expect(result).toEqual({
            closed: [],
            remaining: [{ approvalType: 'credit.limit-exceeded', causes: ['limit-exceeded'] }],
        });
        expect((await request(id)).cancelKey).toBeNull();
        expect(await orderState(id)).toBe('AWAITING_APPROVAL');
        expect(bus.publish).not.toHaveBeenCalled();
    });

    it('closes with the cause-removed reason and releases the order as approved, once', async () => {
        const id = await seed();
        verdict = { remains: false };
        expect((await service.reevaluateOrder(ctx, id)).closed).toEqual(['credit.limit-exceeded']);
        const row = await request(id);
        expect(row.cancelReason).toBe(CREDIT_CAUSE_REMOVED_REASON);
        expect(row.cancelKey).not.toBeNull();
        expect(await orderState(id)).toBe('APPROVED');
        expect(bus.publish).toHaveBeenCalledTimes(1);
        const key = row.cancelKey;
        expect((await service.reevaluateOrder(ctx, id)).closed).toEqual([]);
        expect((await request(id)).cancelKey).toBe(key);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('two parallel evaluations close once', async () => {
        const id = await seed();
        verdict = { remains: false };
        const results = await Promise.all([
            service.reevaluateOrder(ctx, id),
            service.reevaluateOrder(ctx, id),
        ]);
        expect(results.flatMap(r => r.closed)).toEqual(['credit.limit-exceeded']);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('a decision that completed the request first wins; the auto close is a no-op', async () => {
        const id = await seed();
        await dataSource.query(
            `UPDATE external_approval_request SET status='completed', outcome='rejected' WHERE "orderId"=$1`,
            [id],
        );
        await dataSource.query(
            `UPDATE "order" SET "customFieldsApprovalstate"='NEEDS_MANAGER_DECISION' WHERE id=$1`,
            [id],
        );
        verdict = { remains: false };
        expect((await service.reevaluateOrder(ctx, id)).closed).toEqual([]);
        expect(await orderState(id)).toBe('NEEDS_MANAGER_DECISION');
        expect(bus.publish).not.toHaveBeenCalled();
    });

    it('a sweep with a batch smaller than the open set reaches every request over successive runs', async () => {
        const ids = [await seed(), await seed(), await seed()];
        verdict = { remains: false };
        service.sweepBatch = 2;
        expect(await service.sweep()).toBe(2);
        expect(await service.sweep()).toBe(1);
        expect(await service.sweep()).toBe(0);
        for (const id of ids) expect((await request(id)).cancelKey).not.toBeNull();
    });

    it('placement under the credit-exposure lock and the re-evaluation of the same counterparty both finish', async () => {
        const id = await seed();
        verdict = { remains: false };
        const placement = withAggregateLock(
            lockedConnection,
            ctx,
            'credit-exposure:7',
            async tx => {
                await new Promise(resolve => setTimeout(resolve, 150));
                await dataSource.query('SELECT 1');
                return tx === undefined ? 0 : 1;
            },
        );
        const [placed, result] = await Promise.race([
            Promise.all([placement, service.reevaluateOrder(ctx, id)]),
            new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('deadlock: did not finish')), 10_000),
            ),
        ]);
        expect(placed).toBe(1);
        expect(result.closed).toEqual(['credit.limit-exceeded']);
    });

    it('a kind without an adapter is left alone', async () => {
        const id = await seed('accepted', 'price.below-floor');
        verdict = { remains: false };
        expect((await service.reevaluateOrder(ctx, id)).closed).toEqual([]);
        expect((await request(id)).cancelKey).toBeNull();
    });
});
