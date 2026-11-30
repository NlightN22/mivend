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
const { schema, extra } = testSchemaOptions('external_approvals_two_kinds');
let dataSource: DataSource;
let connection: unknown;
let store: SqlResultStore;
const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };

const CREDIT = 'credit.limit-exceeded';
const FLOOR = 'price.below-floor';

interface Kind {
    approvalType: string;
    approvalId: string;
    key: string;
}
interface Seed {
    orderId: number;
    orderUuid: string;
    credit: Kind;
    floor: Kind;
}

async function seed(): Promise<Seed> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsApprovalstate") VALUES ('AWAITING_APPROVAL') RETURNING id`,
    );
    const kind = (approvalType: string): Kind => ({
        approvalType,
        approvalId: randomUUID(),
        key: randomUUID(),
    });
    const s = { orderId: id, orderUuid: randomUUID(), credit: kind(CREDIT), floor: kind(FLOOR) };
    for (const k of [s.credit, s.floor]) {
        await dataSource.query(
            `INSERT INTO external_approval_request (uuid, "orderId", "orderUuid", "approvalType", version, "idempotencyKey", status, "approvalId")
             VALUES ($1, $2, $3, $4, 1, $5, 'accepted', $6)`,
            [randomUUID(), s.orderId, s.orderUuid, k.approvalType, k.key, k.approvalId],
        );
    }
    return s;
}

const message = (
    s: Seed,
    k: Kind,
    outcome: 'approved' | 'rejected',
    offset: string,
): ResultMessage => ({
    value: JSON.stringify(
        approvalEvent({
            entityId: s.orderUuid,
            causationId: k.key,
            payload: { approvalId: k.approvalId, outcome },
        }),
    ),
    key: k.approvalId,
    partition: 0,
    offset,
});

const handle = (m: ResultMessage) => handleResultMessage(store, bus as never, ctx, m);
const orderRow = async (s: Seed): Promise<{ state: string; reason: string | null }> =>
    (
        await dataSource.query(
            `SELECT "customFieldsApprovalstate" state, "customFieldsApprovalreason" reason FROM "order" WHERE id=$1`,
            [s.orderId],
        )
    )[0];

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

describe('result handler with two approval kinds on real Postgres', () => {
    beforeEach(() => bus.publish.mockClear());

    it('approves the order only after both kinds are approved', async () => {
        const s = await seed();
        await handle(message(s, s.credit, 'approved', '1'));
        expect((await orderRow(s)).state).toBe('AWAITING_APPROVAL');
        await handle(message(s, s.floor, 'approved', '2'));
        expect((await orderRow(s)).state).toBe('APPROVED');
    });

    it('a rejected floor wins over an approved credit', async () => {
        const s = await seed();
        await handle(message(s, s.credit, 'approved', '1'));
        await handle(message(s, s.floor, 'rejected', '2'));
        expect(await orderRow(s)).toEqual({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'PRICE_BELOW_FLOOR',
        });
    });

    it('two results of the two kinds arriving at once give the approved aggregate', async () => {
        for (let i = 0; i < 5; i += 1) {
            const s = await seed();
            const outcomes = await Promise.all([
                handle(message(s, s.credit, 'approved', `c${i}`)),
                handle(message(s, s.floor, 'approved', `f${i}`)),
            ]);
            expect(outcomes).toEqual(['applied', 'applied']);
            expect((await orderRow(s)).state).toBe('APPROVED');
        }
    });

    it('concurrent approve of one kind and reject of the other gives a manager decision', async () => {
        const s = await seed();
        await Promise.all([
            handle(message(s, s.credit, 'approved', '1')),
            handle(message(s, s.floor, 'rejected', '2')),
        ]);
        expect((await orderRow(s)).state).toBe('NEEDS_MANAGER_DECISION');
    });
});
