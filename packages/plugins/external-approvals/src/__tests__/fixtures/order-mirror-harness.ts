import { randomUUID } from 'node:crypto';
import { Column, DataSource, Entity, EntityManager, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

class CustomFields {
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', default: 'NOT_REQUIRED' })
    approvalState!: string;
    @Column({ name: 'customFieldsApprovalreason', type: 'text', nullable: true })
    approvalReason!: string | null;
    @Column({ name: 'customFieldsApprovaldetail', type: 'text', nullable: true })
    approvalDetail!: string | null;
    @Column({
        name: 'customFieldsReservationstate',
        type: 'varchar',
        default: 'AWAITING_CONFIRMATION',
    })
    reservationState!: string;
    @Column({ name: 'customFieldsErporderid', type: 'varchar', nullable: true })
    erpOrderId!: string | null;
    @Column({ name: 'customFieldsIsexternal', type: 'boolean', default: false })
    isExternal!: boolean;
}

@Entity('order')
class Order {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'PaymentAuthorized' }) state!: string;
    @Column({ name: 'customFieldsUuid', type: 'varchar', nullable: true }) uuid!: string | null;
    @Column({ type: 'timestamp', default: () => "now() - interval '1 hour'" }) updatedAt!: Date;
    @Column(() => CustomFields, { prefix: false }) customFields!: CustomFields;
}

@Entity('order_line')
class OrderLine {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ name: 'customFieldsManualunitprice', type: 'int', nullable: true })
    manualUnitPrice!: number | null;
}

@Entity('external_approval_request')
@Index(['orderUuid', 'approvalType', 'version'], { unique: true })
class ExternalApprovalRequest {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'varchar', default: '0' }) number!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'varchar' }) approvalType!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'varchar', default: '' }) bodyHash!: string;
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

const mirrors: Record<string, unknown> = {
    Order,
    OrderLine,
    ExternalApprovalRequest,
    ExternalApprovalResult,
};

export interface OrderMirrorHarness {
    dataSource: DataSource;
    connection: never;
    seedOrder(withManualLine?: boolean): Promise<{ id: number; uuid: string }>;
    stateOf(id: number): Promise<{ s: string; r: string | null }>;
    reset(): Promise<void>;
    close(): Promise<void>;
}

// A bare Postgres schema with the order, order line and approval tables the kinds, sweep and result store touch.
export async function openOrderMirror(name: string): Promise<OrderMirrorHarness> {
    const { schema, extra } = testSchemaOptions(name);
    await createTestSchema(schema);
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, OrderLine, ExternalApprovalRequest, ExternalApprovalResult],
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
    } as never;
    return {
        dataSource,
        connection,
        seedOrder: async (withManualLine = true) => {
            const uuid = randomUUID();
            const [{ id }] = await dataSource.query(
                `INSERT INTO "order" ("customFieldsUuid") VALUES ($1) RETURNING id`,
                [uuid],
            );
            if (withManualLine) {
                await dataSource.query(
                    `INSERT INTO order_line ("orderId", "customFieldsManualunitprice") VALUES ($1, 100)`,
                    [id],
                );
            }
            return { id, uuid };
        },
        stateOf: async id =>
            (
                await dataSource.query(
                    `SELECT "customFieldsApprovalstate" s, "customFieldsApprovalreason" r FROM "order" WHERE id=$1`,
                    [id],
                )
            )[0],
        reset: async () => {
            await dataSource.query(
                'TRUNCATE "order", order_line, external_approval_request, external_approval_result RESTART IDENTITY',
            );
        },
        close: async () => {
            await dataSource.destroy();
            await dropTestSchema(schema);
        },
    };
}
