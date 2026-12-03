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
import { CREDIT_SKIP_REASON, OrderCreditGuardService } from '../../order-credit-guard.service';
import { OrderPaymentGuardService } from '../../order-payment-guard.service';
import { CreditFactsService } from '../../credit-facts.service';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { planOutcome } from '../../outcome-plan';
import { SqlRequestOutbox } from '../../request-outbox.store';
import { RequestSweepService } from '../../request-sweep.service';
import { creditFacts } from '../fixtures/credit-facts';

class CustomFields {
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', default: 'NOT_REQUIRED' })
    approvalState!: string;
    @Column({ name: 'customFieldsApprovalreason', type: 'text', nullable: true })
    approvalReason!: string | null;
    @Column({ name: 'customFieldsApprovaldetail', type: 'text', nullable: true })
    approvalDetail!: string | null;
    @Column({ name: 'customFieldsErporderid', type: 'varchar', nullable: true })
    erpOrderId!: string | null;
}

@Entity('order')
class Order {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'ORD-1' }) code!: string;
    @Column({ type: 'varchar', default: 'PaymentAuthorized' }) state!: string;
    @Column({ type: 'varchar', default: 'RUB' }) currencyCode!: string;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
    @Column({ type: 'int', default: 0 }) subTotalWithTax!: number;
    @Column({ type: 'int', default: 0 }) shippingWithTax!: number;
    @Column({ name: 'customFieldsUuid', type: 'varchar', nullable: true }) uuid!: string | null;
    @Column({ type: 'timestamp', default: () => "now() - interval '1 hour'" }) updatedAt!: Date;
    @Column(() => CustomFields, { prefix: false }) customFields!: CustomFields;
}

@Entity('payment')
class Payment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'varchar' }) state!: string;
    @Column({ type: 'text' }) metadata!: string;
    @Column({ type: 'int', default: 0 }) amount!: number;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
}

@Entity('integration_outbox')
class IntegrationOutbox {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ name: 'event_type', type: 'varchar' }) eventType!: string;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
    @Column({ type: 'jsonb' }) payload!: Record<string, unknown>;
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

const mirrors: Record<string, unknown> = {
    Order,
    ExternalApprovalRequest,
    Payment,
    IntegrationOutbox,
};
const { schema, extra } = testSchemaOptions('external_approvals_flow');
let dataSource: DataSource;
let connection: unknown;
let seq = 0;
const ctx = {} as RequestContext;

const overLimit = JSON.stringify({
    public: { creditLimitExceeded: true },
    placement: { route: 'manager-confirmation' },
});

async function seedOrder(
    metadata: string | null = overLimit,
): Promise<{ id: number; uuid: string }> {
    const uuid = randomUUID();
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsUuid", "customFieldsApprovalstate", "customerId")
         VALUES ($1, 'NOT_REQUIRED', 1) RETURNING id`,
        [uuid],
    );
    if (metadata) {
        await dataSource.query(
            `INSERT INTO payment ("orderId", state, metadata) VALUES ($1, 'Authorized', $2)`,
            [id, metadata],
        );
    }
    return { id, uuid };
}

function requestService(
    uuidOf: (id: number) => string,
    overdueDays = 0,
): ExternalApprovalRequestService {
    const facts = {
        load: vi.fn(async (_c: unknown, orderId: number) => ({
            required: true,
            orderId,
            approvalState: (
                await dataSource.query(
                    `SELECT "customFieldsApprovalstate" s FROM "order" WHERE id=$1`,
                    [orderId],
                )
            )[0].s,
            facts: { ...creditFacts, orderUuid: uuidOf(orderId), overdueDays },
        })),
    };
    const numbering = { next: async () => String(++seq).padStart(7, '0') };
    return new ExternalApprovalRequestService(
        connection as never,
        [new CreditApprovalKind(connection as never, facts as never)],
        numbering as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, Payment, ExternalApprovalRequest, IntegrationOutbox],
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
    await dataSource.query(
        'TRUNCATE "order", payment, external_approval_request, integration_outbox RESTART IDENTITY',
    );
});

const typedRowsOf = (uuid: string): Promise<Array<{ approvalType: string; status: string }>> =>
    dataSource.query(
        `SELECT "approvalType", status FROM external_approval_request WHERE "orderUuid" = $1 ORDER BY "approvalType"`,
        [uuid],
    );

const rowsOf = (uuid: string): Promise<Array<{ version: number; status: string }>> =>
    dataSource.query(
        `SELECT version, status FROM external_approval_request WHERE "orderUuid" = $1 ORDER BY version`,
        [uuid],
    );

describe('ensureRequested', () => {
    it('concurrent calls for the same order and version make exactly one row and one state change', async () => {
        const { id, uuid } = await seedOrder();
        const service = requestService(() => uuid);
        await Promise.all(Array.from({ length: 8 }, () => service.ensureRequested(ctx, id)));
        expect(await rowsOf(uuid)).toEqual([{ version: 1, status: 'queued' }]);
        const [order] = await dataSource.query(
            `SELECT "customFieldsApprovalstate" s FROM "order" WHERE id = $1`,
            [id],
        );
        expect(order.s).toBe('AWAITING_APPROVAL');
    });

    it('a changed body gets the next version and the same body is a no-op', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid, 0).ensureRequested(ctx, id);
        await requestService(() => uuid, 0).ensureRequested(ctx, id);
        await requestService(() => uuid, 5).ensureRequested(ctx, id);
        expect((await rowsOf(uuid)).map(r => r.version)).toEqual([1, 2]);
    });

    it('order edited while AWAITING_APPROVAL: version 2 is queued, version 1 stays open, the state stays', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid, 0).ensureRequested(ctx, id);
        await requestService(() => uuid, 5).ensureRequested(ctx, id);
        expect(await rowsOf(uuid)).toEqual([
            { version: 1, status: 'queued' },
            { version: 2, status: 'queued' },
        ]);
        const [order] = await dataSource.query(
            `SELECT "customFieldsApprovalstate" s FROM "order" WHERE id = $1`,
            [id],
        );
        expect(order.s).toBe('AWAITING_APPROVAL');
    });

    it('checkout is unaffected by an unreachable service: only a queued row is written', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid).ensureRequested(ctx, id);
        const [row] = await dataSource.query(
            `SELECT status, "httpStatus" FROM external_approval_request WHERE "orderUuid" = $1`,
            [uuid],
        );
        expect(row).toEqual({ status: 'queued', httpStatus: null });
    });
});

describe('sender outbox', () => {
    it('two concurrent claims never return the same row', async () => {
        for (let i = 0; i < 6; i += 1) {
            const { id, uuid } = await seedOrder();
            await requestService(() => uuid).ensureRequested(ctx, id);
        }
        const outbox = new SqlRequestOutbox(connection as never);
        const now = new Date(Date.now() + 1000);
        const batches = await Promise.all([
            outbox.claimDue(ctx, now, 4, 60_000),
            outbox.claimDue(ctx, now, 4, 60_000),
        ]);
        const ids = batches.flat().map(r => r.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).toHaveLength(6);
    });

    it('a lease that has not expired is not claimed again, an expired one is', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid).ensureRequested(ctx, id);
        const outbox = new SqlRequestOutbox(connection as never);
        const now = new Date(Date.now() + 1000);
        expect(await outbox.claimDue(ctx, now, 5, 60_000)).toHaveLength(1);
        expect(await outbox.claimDue(ctx, now, 5, 60_000)).toHaveLength(0);
        expect(
            await outbox.claimDue(ctx, new Date(now.getTime() + 61_000), 5, 60_000),
        ).toHaveLength(1);
    });

    it('records not-required on the row and the order, and ignores a stale record', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid).ensureRequested(ctx, id);
        const outbox = new SqlRequestOutbox(connection as never);
        const [claimed] = await outbox.claimDue(ctx, new Date(Date.now() + 1000), 5, 60_000);
        const plan = planOutcome(
            claimed,
            { kind: 'not-required', approvalId: randomUUID() },
            new Date(),
        );
        await outbox.record(ctx, claimed, plan);
        await outbox.record(
            ctx,
            claimed,
            planOutcome(claimed, { kind: 'terminal', httpStatus: 400, error: 'late' }, new Date()),
        );
        const [row] = await dataSource.query(
            `SELECT status, "sentAt" FROM external_approval_request WHERE id = $1`,
            [claimed.id],
        );
        expect(row.status).toBe('not-required');
        expect(row.sentAt).not.toBeNull();
        const [order] = await dataSource.query(
            `SELECT "customFieldsApprovalstate" s FROM "order" WHERE id = $1`,
            [id],
        );
        expect(order.s).toBe('NOT_REQUIRED');
    });

    it('a terminal failure moves the order to a manager decision with a reason', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid).ensureRequested(ctx, id);
        const outbox = new SqlRequestOutbox(connection as never);
        const [claimed] = await outbox.claimDue(ctx, new Date(Date.now() + 1000), 5, 60_000);
        await outbox.record(
            ctx,
            claimed,
            planOutcome(
                claimed,
                { kind: 'terminal', httpStatus: 409, error: 'HTTP 409' },
                new Date(),
            ),
        );
        const [order] = await dataSource.query(
            `SELECT "customFieldsApprovalstate" s, "customFieldsApprovalreason" r, "customFieldsApprovaldetail" d FROM "order" WHERE id = $1`,
            [id],
        );
        expect(order.s).toBe('NEEDS_MANAGER_DECISION');
        expect(order.r).toBe('REQUEST_FAILED');
        expect(order.d).toBe('HTTP 409');
    });
});

describe('placement trigger SQL and sweep', () => {
    function factsService(): CreditFactsService {
        const counterparty = {
            id: 5,
            erpId: 'cp',
            legalName: 'Customer',
            shortName: 'C',
            creditLimit: 100,
            creditBalance: 1,
            managerErpId: 'm',
        };
        return new CreditFactsService(
            connection as never,
            { getForCustomer: async () => counterparty } as never,
            { sumUnconfirmedRubles: async () => 0 } as never,
            {
                daysFor: async () => 0,
                pictureFor: async () => ({ days: 0, amountKopecks: 0, documents: null }),
            } as never,
            { assess: async () => null } as never,
        );
    }

    it('requires a request only for the stored over-limit manager-confirmation placement', async () => {
        const over = await seedOrder();
        const erpNow = await seedOrder(
            JSON.stringify({
                public: { creditLimitExceeded: true },
                placement: { route: 'erp-now' },
            }),
        );
        const noPayment = await seedOrder(null);
        const service = factsService();
        expect((await service.load(ctx, over.id)).required).toBe(true);
        expect((await service.load(ctx, erpNow.id)).required).toBe(false);
        expect((await service.load(ctx, noPayment.id)).required).toBe(false);
    });

    it('the sweep queues only over-limit orders without a request row', async () => {
        const withRow = await seedOrder();
        const missing = await seedOrder();
        const other = await seedOrder(null);
        await requestService(() => withRow.uuid).ensureRequested(ctx, withRow.id);
        const uuids = new Map([
            [missing.id, missing.uuid],
            [other.id, other.uuid],
        ]);
        const requests = requestService(id => uuids.get(id) ?? randomUUID());
        const sweep = new RequestSweepService(
            [new CreditApprovalKind(connection as never, {} as never)],
            requests,
            {
                create: async () => ctx,
            } as never,
        );
        expect(await sweep.sweep()).toBe(1);
        expect(await rowsOf(missing.uuid)).toHaveLength(1);
        expect(await rowsOf(other.uuid)).toHaveLength(0);
    });
    it('the sweep also queues an order whose send was skipped for a credit approval', async () => {
        const skipped = await seedOrder(null);
        const other = await seedOrder(null);
        await dataSource.query(
            `INSERT INTO integration_outbox (event_type, status, last_error, payload) VALUES
                ('order.confirmed', 'skipped', $1, $2),
                ('order.confirmed', 'skipped', 'another reason', $3),
                ('order.cancelled', 'skipped', $1, $3)`,
            [
                CREDIT_SKIP_REASON,
                JSON.stringify({ orderId: String(skipped.id) }),
                JSON.stringify({ orderId: String(other.id) }),
            ],
        );
        const requests = requestService(() => skipped.uuid);
        const sweep = new RequestSweepService(
            [new CreditApprovalKind(connection as never, {} as never)],
            requests,
            { create: async () => ctx } as never,
        );
        expect(await sweep.sweep()).toBe(1);
        expect(await rowsOf(skipped.uuid)).toHaveLength(1);
        expect(await rowsOf(other.uuid)).toHaveLength(0);
    });

    it('the sweep never picks a prepayment placement, unpaid, paid or card', async () => {
        const prepay = (reserveDays: number | null): string =>
            JSON.stringify({ public: {}, placement: { route: 'erp-now', reserveDays } });
        const unpaid = await seedOrder(prepay(3));
        const paid = await seedOrder(prepay(3));
        const card = await seedOrder(prepay(null));
        for (const o of [unpaid, paid, card]) {
            await dataSource.query(`UPDATE "order" SET "subTotalWithTax" = 1000 WHERE id = $1`, [
                o.id,
            ]);
        }
        await dataSource.query(
            `INSERT INTO payment ("orderId", state, metadata, amount) VALUES ($1, 'Settled', '{}', 1000)`,
            [paid.id],
        );
        const kind = new CreditApprovalKind(connection as never, {} as never);
        const found = await kind.findUnrequested(ctx, 50);
        for (const o of [unpaid, paid, card]) expect(found).not.toContain(o.id);
    });

    it('the payment guard lets an unpaid order through only on an approved, not withdrawn prepayment request', async () => {
        const order = await seedOrder(null);
        await dataSource.query(`UPDATE "order" SET "subTotalWithTax" = 1000 WHERE id = $1`, [
            order.id,
        ]);
        const guard = new OrderPaymentGuardService(
            {
                getRepository: (c: RequestContext, entity: unknown) =>
                    typeof entity === 'string'
                        ? (
                              connection as { getRepository: (...a: unknown[]) => unknown }
                          ).getRepository(c, entity)
                        : { findOne: async () => ({ id: order.id, totalWithTax: 1000 }) },
            } as never,
            { assess: async () => ({ limitControlled: false }) } as never,
        );
        const seed = (
            version: number,
            outcome: string | null,
            cancelKey: string | null,
        ): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO external_approval_request (uuid, number, "orderId", "orderUuid", "approvalType", version, "bodyHash", "requestBody", "idempotencyKey", outcome, "cancelKey")
                 VALUES ($1, $2, $3, $4, 'credit.limit-exceeded', $5, 'h', $6, $1, $7, $8)`,
                [
                    randomUUID(),
                    `G-${++seq}`,
                    order.id,
                    order.uuid,
                    version,
                    JSON.stringify({ credit: { reason: 'prepayment', orderAmount: 10 } }),
                    outcome,
                    cancelKey,
                ],
            );
        expect(await guard.blocksSend(ctx, order.id)).toBe(true);
        await seed(1, 'approved', null);
        expect(await guard.blocksSend(ctx, order.id)).toBe(false);
        await seed(2, 'rejected', null);
        expect(await guard.blocksSend(ctx, order.id)).toBe(true);
        await seed(3, 'approved', randomUUID());
        expect(await guard.blocksSend(ctx, order.id)).toBe(true);
    });

    it('the credit guard lets a not-required answer through for the current amount only', async () => {
        const { id, uuid } = await seedOrder();
        await requestService(() => uuid).ensureRequested(ctx, id);
        const sameFacts = {
            load: async () => ({
                required: true,
                orderId: id,
                approvalState: 'NOT_REQUIRED',
                facts: { ...creditFacts, orderUuid: uuid, overdueDays: 0 },
            }),
        };
        const guard = new OrderCreditGuardService(connection as never, sameFacts as never);
        expect(await guard.blocksSend(ctx, id)).toBe(true);
        await dataSource.query(
            `UPDATE external_approval_request SET status = 'not-required', outcome = NULL WHERE "orderId" = $1`,
            [id],
        );
        await dataSource.query(
            `UPDATE "order" SET "subTotalWithTax" = (SELECT ROUND(("requestBody" -> 'credit' ->> 'orderAmount')::numeric * 100)
                FROM external_approval_request WHERE "orderId" = $1), "shippingWithTax" = 0 WHERE id = $1`,
            [id],
        );
        expect(await guard.blocksSend(ctx, id)).toBe(false);
        await dataSource.query(
            `UPDATE external_approval_request SET "cancelKey" = $2 WHERE "orderId" = $1`,
            [id, randomUUID()],
        );
        expect(await guard.blocksSend(ctx, id)).toBe(true);
        await dataSource.query(
            `UPDATE external_approval_request SET "cancelKey" = NULL WHERE "orderId" = $1`,
            [id],
        );
        await dataSource.query(
            `UPDATE "order" SET "subTotalWithTax" = "subTotalWithTax" + 500 WHERE id = $1`,
            [id],
        );
        expect(await guard.blocksSend(ctx, id)).toBe(true);
    });

    it('the payment guard sums only settled payments of the order', async () => {
        const order = await seedOrder(null);
        await dataSource.query(`UPDATE "order" SET "subTotalWithTax" = 1000 WHERE id = $1`, [
            order.id,
        ]);
        const insert = (state: string, amount: number): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO payment ("orderId", state, metadata, amount) VALUES ($1, $2, '{}', $3)`,
                [order.id, state, amount],
            );
        const guard = new OrderPaymentGuardService(
            {
                getRepository: (c: RequestContext, entity: unknown) =>
                    typeof entity === 'string'
                        ? (
                              connection as { getRepository: (...a: unknown[]) => unknown }
                          ).getRepository(c, entity)
                        : { findOne: async () => ({ id: order.id, totalWithTax: 1000 }) },
            } as never,
            { assess: async () => ({ limitControlled: false }) } as never,
        );
        await insert('Authorized', 1000);
        await insert('Declined', 1000);
        expect(await guard.blocksSend(ctx, order.id)).toBe(true);
        await insert('Settled', 600);
        expect(await guard.blocksSend(ctx, order.id)).toBe(true);
        await insert('Settled', 400);
        expect(await guard.blocksSend(ctx, order.id)).toBe(false);
    });

    it('two registered kinds make two independent requests', async () => {
        const order = await seedOrder();
        const second = {
            approvalType: 'kind.second',
            load: async (_c: unknown, id: number) => ({
                required: true as const,
                orderId: id,
                orderUuid: order.uuid,
                approvalState: 'NOT_REQUIRED' as const,
                facts: {},
            }),
            buildBody: (_f: unknown, version: number) => ({ version }),
            findUnrequested: async () => [],
        };
        const base = requestService(() => order.uuid) as unknown as { kinds: unknown[] };
        const numbering = { next: async () => String(++seq).padStart(7, '0') };
        const service = new ExternalApprovalRequestService(
            connection as never,
            [...base.kinds, second] as never,
            numbering as never,
            { instanceType: 'central' },
            { softReserveOrder: async () => 0 } as never,
        );
        expect(await service.ensureRequested(ctx, order.id)).toBe('created');
        expect(await service.ensureRequested(ctx, order.id)).toBe('unchanged');
        const rows = await typedRowsOf(order.uuid);
        expect(rows.map(r => r.approvalType)).toEqual(['credit.limit-exceeded', 'kind.second']);
    });
});
