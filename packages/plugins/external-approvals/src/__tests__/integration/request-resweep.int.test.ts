import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, Index, PrimaryColumn } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RequestResweepService, RESEND_MAX_FAILED_VERSIONS } from '../../request-resweep.service';

@Entity('order')
class OrderMirror {
    @PrimaryColumn({ type: 'int' }) id!: number;
    @Column({ type: 'varchar' }) state!: string;
    @Column({ type: 'varchar', nullable: true }) customFieldsErporderid!: string | null;
    @Column({ type: 'varchar' }) customFieldsApprovalstate!: string;
    @Column({ type: 'varchar', nullable: true }) customFieldsApprovalreason!: string | null;
    @Column({ type: 'timestamptz', default: () => 'now()' }) updatedAt!: Date;
}

@Entity('external_approval_request')
@Index(['orderUuid', 'approvalType', 'version'], { unique: true })
class RequestMirror {
    @PrimaryColumn({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'varchar' }) approvalType!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'uuid', nullable: true }) cancelKey!: string | null;
    @Column({ type: 'timestamptz' }) updatedAt!: Date;
}

const { schema, extra } = testSchemaOptions('external_approvals_resweep');
let ds: DataSource;
const ago = (minutes: number): Date => new Date(Date.now() - minutes * 60_000);

async function order(id: number, state: string, reason: string | null): Promise<void> {
    await ds.getRepository(OrderMirror).insert({
        id,
        state: 'ArrangingPayment',
        customFieldsErporderid: null,
        customFieldsApprovalstate: state,
        customFieldsApprovalreason: reason,
    });
}

async function request(
    orderId: number,
    orderUuid: string,
    version: number,
    status: string,
    updatedAt: Date,
): Promise<void> {
    await ds.getRepository(RequestMirror).insert({
        uuid: randomUUID(),
        orderId,
        orderUuid,
        approvalType: 'floor',
        version,
        status,
        cancelKey: null,
        updatedAt,
    });
}

function service(seen: number[]): RequestResweepService {
    const connection = {
        getRepository: () => ({ query: (sql: string, p: unknown[]) => ds.query(sql, p) }),
    };
    const requests = {
        ensureRequested: async (_c: unknown, id: number) => {
            seen.push(id);
            return 'created';
        },
    };
    return new RequestResweepService(
        connection as never,
        requests as never,
        { create: async () => ({}) } as never,
    );
}

beforeAll(async () => {
    await createTestSchema(schema);
    ds = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [OrderMirror, RequestMirror],
        synchronize: true,
    });
    await ds.initialize();
});

afterAll(async () => {
    await ds.destroy();
    await dropTestSchema(schema);
});

describe('request resweep selection', () => {
    it('picks an order whose newest request failed past the cooldown, once the budget allows', async () => {
        await order(1, 'NEEDS_MANAGER_DECISION', 'REQUEST_FAILED');
        await request(1, randomUUID(), 1, 'failed', ago(60));
        await order(2, 'NEEDS_MANAGER_DECISION', 'REQUEST_FAILED');
        await request(2, randomUUID(), 1, 'failed', ago(5));
        await order(3, 'NEEDS_MANAGER_DECISION', 'REQUEST_FAILED');
        const capped = randomUUID();
        for (let v = 1; v <= RESEND_MAX_FAILED_VERSIONS; v += 1) {
            await request(3, capped, v, 'failed', ago(60));
        }
        await order(4, 'NEEDS_MANAGER_DECISION', 'REQUEST_FAILED');
        const superseded = randomUUID();
        await request(4, superseded, 1, 'failed', ago(60));
        await request(4, superseded, 2, 'accepted', ago(60));
        const seen: number[] = [];
        await service(seen).resendFailed();
        expect(seen).toEqual([1]);
    });

    it('picks only held orders with a re-sweepable hold code, oldest first', async () => {
        await order(10, 'NEEDS_MANAGER_DECISION', 'FLOOR_NO_MANAGER');
        await order(11, 'NEEDS_MANAGER_DECISION', 'APPROVAL_REJECTED');
        await order(12, 'AWAITING_APPROVAL', null);
        await order(13, 'NEEDS_MANAGER_DECISION', 'CREDIT_NO_MANAGER');
        const seen: number[] = [];
        await service(seen).reevaluateHeld();
        expect(seen).toEqual([10, 13]);
    });

    it('lets exactly one of concurrent next-version inserts win after a failed request', async () => {
        const orderUuid = randomUUID();
        await request(20, orderUuid, 1, 'failed', ago(60));
        const results = await Promise.allSettled(
            Array.from({ length: 8 }, () => request(20, orderUuid, 2, 'queued', new Date())),
        );
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    });
});
