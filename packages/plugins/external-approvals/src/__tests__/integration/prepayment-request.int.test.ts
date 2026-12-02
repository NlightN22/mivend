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

import { CreditApprovalKind } from '../../credit-approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { OrderPaymentGuardService } from '../../order-payment-guard.service';
import { PrepaymentApprovalService } from '../../prepayment/prepayment-approval.service';
import { CREDIT_APPROVAL_TYPE } from '../../types';
import { creditFacts } from '../fixtures/credit-facts';

class OrderCustomFields {
    @Column({ name: 'customFieldsUuid', type: 'varchar', nullable: true }) uuid!: string | null;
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
    @Column({ type: 'varchar', default: 'ORD-1' }) code!: string;
    @Column({ type: 'varchar', default: 'ArrangingPayment' }) state!: string;
    @Column({ type: 'int', default: 0 }) subTotalWithTax!: number;
    @Column({ type: 'int', default: 0 }) shippingWithTax!: number;
    @Column(() => OrderCustomFields, { prefix: false }) customFields!: OrderCustomFields;
    get totalWithTax(): number {
        return this.subTotalWithTax + this.shippingWithTax;
    }
}

@Entity('payment')
class Payment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'varchar' }) state!: string;
    @Column({ type: 'int', default: 0 }) amount!: number;
}

@Entity('external_approval_request')
@Index(['orderUuid', 'approvalType', 'version'], { unique: true })
class ExternalApprovalRequest {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'varchar' }) approvalType!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'varchar' }) bodyHash!: string;
    @Column({ type: 'jsonb' }) requestBody!: Record<string, unknown>;
    @Column({ type: 'uuid' }) idempotencyKey!: string;
    @Column({ type: 'varchar', default: 'queued' }) status!: string;
    @Column({ type: 'varchar', nullable: true }) outcome!: string | null;
    @Column({ type: 'text', nullable: true }) outcomeReason!: string | null;
    @Column({ type: 'int', nullable: true }) httpStatus!: number | null;
    @Column({ type: 'text', nullable: true }) lastError!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) nextRetryAt!: Date | null;
    @Column({ type: 'uuid', nullable: true }) cancelKey!: string | null;
    @Column({ type: 'timestamp', default: () => 'now()' }) updatedAt!: Date;
}

const mirrors: Record<string, unknown> = { Order, Payment, ExternalApprovalRequest };
const { schema, extra } = testSchemaOptions('external_approvals_prepayment');
let dataSource: DataSource;
let connection: unknown;
let seq = 0;
let noManager = false;
let paid = false;
let hiddenOrderId = -1;
const ctx = {} as RequestContext;
const createHistoryEntryForOrder = vi.fn();
const floorLoad = vi.fn(async (_c: unknown, orderId: number) => ({
    required: true,
    orderId,
    orderUuid: randomUUID(),
    approvalState: 'NOT_REQUIRED',
    facts: {},
}));
const floorKind = {
    approvalType: 'floor.price-below-minimum',
    load: floorLoad,
    buildBody: () => ({}),
    findUnrequested: async () => [],
};

async function seedOrder(state = 'ArrangingPayment', total = 100_000): Promise<number> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" (state, "subTotalWithTax", "shippingWithTax", "customFieldsUuid")
         VALUES ($1, $2, 0, $3) RETURNING id`,
        [state, total, randomUUID()],
    );
    return id;
}

const facts = {
    load: async (_c: unknown, orderId: number) => {
        const [o] = await dataSource.query(
            `SELECT "customFieldsUuid" u, "subTotalWithTax" + "shippingWithTax" total FROM "order" WHERE id=$1`,
            [orderId],
        );
        if (paid) return { required: false, reason: 'not an over-limit placement' };
        if (noManager) {
            return {
                required: false,
                reason: 'held',
                managerDecision: {
                    orderId,
                    approvalState: 'NOT_REQUIRED',
                    code: 'CREDIT_NO_MANAGER',
                },
            };
        }
        return {
            required: true,
            orderId,
            approvalState: 'NOT_REQUIRED',
            facts: {
                ...creditFacts,
                orderUuid: o.u,
                orderTotalKopecks: Number(o.total),
                creditLimitRubles: 0,
                reason: 'prepayment',
            },
        };
    },
};

function services(): { prepayment: PrepaymentApprovalService; guard: OrderPaymentGuardService } {
    const kinds = [new CreditApprovalKind(connection as never, facts as never), floorKind];
    const requests = new ExternalApprovalRequestService(
        connection as never,
        kinds as never,
        { next: async () => String(++seq).padStart(7, '0') } as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
    const visibility = {
        buildVisibleOrdersQuery: async () => {
            let orderId = 0;
            const qb = {
                alias: 'o',
                andWhere: (_s: string, p: { orderId: number }) => ((orderId = p.orderId), qb),
                getOne: async () =>
                    orderId === hiddenOrderId
                        ? null
                        : ((await dataSource.getRepository(Order).findOneBy({ id: orderId })) ??
                          null),
            };
            return qb;
        },
    };
    const prepayment = new PrepaymentApprovalService(
        connection as never,
        visibility as never,
        facts as never,
        requests,
        { createHistoryEntryForOrder } as never,
        kinds as never,
    );
    const guard = new OrderPaymentGuardService(
        connection as never,
        { assess: async () => ({ limitControlled: false }) } as never,
    );
    return { prepayment, guard };
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, Payment, ExternalApprovalRequest],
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
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE "order", payment, external_approval_request RESTART IDENTITY');
    noManager = false;
    paid = false;
    hiddenOrderId = -1;
    vi.clearAllMocks();
});

const rowsOf = (orderId: number): Promise<Array<{ approvalType: string; version: number }>> =>
    dataSource.query(
        `SELECT "approvalType", version FROM external_approval_request WHERE "orderId" = $1 ORDER BY id`,
        [orderId],
    );

describe('PrepaymentApprovalService.request', () => {
    it('concurrent calls create exactly one request and one history note', async () => {
        const id = await seedOrder();
        const { prepayment } = services();
        await Promise.all(Array.from({ length: 6 }, () => prepayment.request(ctx, id)));
        expect(await rowsOf(id)).toEqual([{ approvalType: CREDIT_APPROVAL_TYPE, version: 1 }]);
        expect(createHistoryEntryForOrder).toHaveBeenCalledTimes(1);
    });

    it('requests only the credit kind, never the floor one', async () => {
        const id = await seedOrder();
        await services().prepayment.request(ctx, id);
        expect((await rowsOf(id)).map(r => r.approvalType)).toEqual([CREDIT_APPROVAL_TYPE]);
        expect(floorLoad).not.toHaveBeenCalled();
    });

    it('returns the existing state without a new request', async () => {
        const id = await seedOrder();
        const { prepayment } = services();
        await prepayment.request(ctx, id);
        expect(await prepayment.request(ctx, id)).toEqual({ canRequest: false, state: 'waiting' });
        expect(await rowsOf(id)).toHaveLength(1);
    });

    it('refuses a cancelled order, an order without a manager and a visibility miss', async () => {
        const { prepayment } = services();
        const cancelled = await seedOrder('Cancelled');
        await expect(prepayment.request(ctx, cancelled)).rejects.toThrow('cancelled');
        const hidden = await seedOrder();
        hiddenOrderId = hidden;
        await expect(prepayment.request(ctx, hidden)).rejects.toThrow('Order not found');
        hiddenOrderId = -1;
        noManager = true;
        const id = await seedOrder();
        await expect(prepayment.request(ctx, id)).rejects.toThrow('no assigned manager');
        expect(await dataSource.query(`SELECT 1 FROM external_approval_request`)).toHaveLength(0);
        const [o] = await dataSource.query(
            `SELECT "customFieldsApprovalstate" s FROM "order" WHERE id = $1`,
            [id],
        );
        expect(o.s).toBe('NOT_REQUIRED');
    });

    it('refuses an order that is not an unpaid prepayment order', async () => {
        const id = await seedOrder();
        paid = true;
        await expect(services().prepayment.request(ctx, id)).rejects.toThrow(
            'not an unpaid prepayment order',
        );
    });

    it('an approval is bound to the amount: an edit blocks the send and allows a new version', async () => {
        const id = await seedOrder('ArrangingPayment', 100_000);
        const { prepayment, guard } = services();
        await prepayment.request(ctx, id);
        await dataSource.query(
            `UPDATE external_approval_request SET status = 'completed', outcome = 'approved' WHERE "orderId" = $1`,
            [id],
        );
        expect(await guard.blocksSend(ctx, id)).toBe(false);
        expect((await prepayment.view(ctx, id)).state).toBe('approved');

        await dataSource.query(`UPDATE "order" SET "subTotalWithTax" = 150000 WHERE id = $1`, [id]);
        expect(await guard.blocksSend(ctx, id)).toBe(true);
        expect(await prepayment.view(ctx, id)).toEqual({ canRequest: true, state: null });

        expect(await prepayment.request(ctx, id)).toEqual({ canRequest: false, state: 'waiting' });
        expect((await rowsOf(id)).map(r => r.version)).toEqual([1, 2]);
        expect(await guard.blocksSend(ctx, id)).toBe(true);
    });

    it('a not-required answer releases the send for the current amount only and stops showing waiting', async () => {
        const id = await seedOrder('ArrangingPayment', 100_000);
        const { prepayment, guard } = services();
        await prepayment.request(ctx, id);
        await dataSource.query(
            `UPDATE external_approval_request SET status = 'not-required', outcome = NULL WHERE "orderId" = $1`,
            [id],
        );
        expect(await guard.blocksSend(ctx, id)).toBe(false);
        expect((await prepayment.view(ctx, id)).state).toBe('approved');

        await dataSource.query(`UPDATE "order" SET "subTotalWithTax" = 150000 WHERE id = $1`, [id]);
        expect(await guard.blocksSend(ctx, id)).toBe(true);
        expect(await prepayment.view(ctx, id)).toEqual({ canRequest: true, state: null });
    });

    it('a withdrawn not-required request blocks the send', async () => {
        const id = await seedOrder('ArrangingPayment', 100_000);
        const { prepayment, guard } = services();
        await prepayment.request(ctx, id);
        await dataSource.query(
            `UPDATE external_approval_request SET status = 'not-required', "cancelKey" = $2 WHERE "orderId" = $1`,
            [id, randomUUID()],
        );
        expect(await guard.blocksSend(ctx, id)).toBe(true);
    });
});
