import { randomUUID } from 'node:crypto';
import { Column, DataSource, Entity, EntityManager, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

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
    @Column({ type: 'text', nullable: true }) rawPayload!: string | null;
    @Column({ type: 'timestamptz' }) receivedAt!: Date;
}

const mirrors: Record<string, unknown> = { Order, ExternalApprovalRequest, ExternalApprovalResult };
const { schema, extra } = testSchemaOptions('external_approvals_result');
export const h = {} as { dataSource: DataSource; connection: unknown; store: SqlResultStore };

export interface Seed {
    orderId: number;
    orderUuid: string;
    approvalId: string;
    key: string;
}

export async function seed(
    version = 1,
    status = 'accepted',
    orderState = 'AWAITING_APPROVAL',
): Promise<Seed> {
    const [{ id }] = await h.dataSource.query(
        `INSERT INTO "order" ("customFieldsApprovalstate") VALUES ($1) RETURNING id`,
        [orderState],
    );
    const s = { orderId: id, orderUuid: randomUUID(), approvalId: randomUUID(), key: randomUUID() };
    await addRequest(s, version, status, status === 'sent' ? null : s.approvalId);
    return s;
}

export async function addRequest(
    s: Seed,
    version: number,
    status: string,
    approvalId: string | null,
): Promise<void> {
    await h.dataSource.query(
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

export const message = (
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

export async function openHarness(): Promise<void> {
    await createTestSchema(schema);
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, ExternalApprovalRequest, ExternalApprovalResult],
        synchronize: true,
    });
    await dataSource.initialize();
    h.dataSource = dataSource;
    const managerOf = (c: RequestContext): EntityManager | undefined =>
        (c as unknown as { __manager?: EntityManager }).__manager;
    h.connection = {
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
    h.store = new SqlResultStore(h.connection as never, []);
}

export async function closeHarness(): Promise<void> {
    await h.dataSource?.destroy();
    await dropTestSchema(schema);
}

export async function truncateAll(): Promise<void> {
    await h.dataSource.query(
        'TRUNCATE "order", external_approval_request, external_approval_result RESTART IDENTITY',
    );
}
