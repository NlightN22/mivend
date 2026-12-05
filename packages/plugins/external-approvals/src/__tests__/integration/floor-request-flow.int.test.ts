import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, EntityManager, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import type { ApprovalKind } from '../../approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { reevaluateEditedOrder } from '../../order-edit-reevaluation.service';
import { FloorApprovalKind } from '../../floor-approval-kind';
import { FLOOR_NO_PRODUCT_ID_CODE } from '../../floor-facts';
import type { FloorLoad } from '../../floor-facts.service';
import { RequestSweepService } from '../../request-sweep.service';
import { FLOOR_APPROVAL_TYPE } from '../../types';
import { floorFacts } from '../fixtures/floor-facts';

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
    @Column({ type: 'timestamptz', nullable: true }) nextRetryAt!: Date | null;
    @Column({ type: 'uuid', nullable: true }) cancelKey!: string | null;
    @Column({ type: 'text', nullable: true }) cancelReason!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) cancelRequestedAt!: Date | null;
    @Column({ type: 'timestamptz', nullable: true }) cancelNextRetryAt!: Date | null;
    @Column({ type: 'int', default: 0 }) cancelRetryCount!: number;
    @Column({ type: 'text', nullable: true }) cancelError!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) cancelledAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) outcome!: string | null;
    @Column({ type: 'text', nullable: true }) outcomeReason!: string | null;
    @Column({ type: 'int', nullable: true }) httpStatus!: number | null;
    @Column({ type: 'text', nullable: true }) lastError!: string | null;
    @Column({ type: 'varchar', nullable: true }) approvalId!: string | null;
}

const mirrors: Record<string, unknown> = { Order, ExternalApprovalRequest };
const { schema, extra } = testSchemaOptions('external_approvals_floor');
let dataSource: DataSource;
let connection: unknown;
let seq = 0;
const ctx = {} as RequestContext;

async function seedOrder(set = ''): Promise<{ id: number; uuid: string }> {
    const uuid = randomUUID();
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsUuid") VALUES ($1) RETURNING id`,
        [uuid],
    );
    if (set) await dataSource.query(`UPDATE "order" SET ${set} WHERE id = $1`, [id]);
    return { id, uuid };
}

function stateOf(id: number): Promise<{ s: string; r: string | null }> {
    return dataSource
        .query(
            `SELECT "customFieldsApprovalstate" s, "customFieldsApprovalreason" r FROM "order" WHERE id=$1`,
            [id],
        )
        .then(rows => rows[0]);
}

function floorKind(loadFor: (id: number, uuid: string) => FloorLoad): FloorApprovalKind {
    const facts = {
        load: async (_c: unknown, orderId: number) => {
            const [o] = await dataSource.query(
                `SELECT "customFieldsUuid" u, "customFieldsApprovalstate" s FROM "order" WHERE id=$1`,
                [orderId],
            );
            return { ...loadFor(orderId, o.u), approvalState: o.s };
        },
    };
    return new FloorApprovalKind(
        connection as never,
        facts as never,
        {
            enrich: async (_ctx: unknown, f: unknown) => f,
        } as never,
    );
}

const requestLoad =
    (unitPrice = 9_999) =>
    (orderId: number, uuid: string): FloorLoad => ({
        outcome: 'request',
        orderId,
        orderUuid: uuid,
        approvalState: 'NOT_REQUIRED',
        approvalReason: null,
        facts: {
            ...floorFacts,
            orderUuid: uuid,
            lines: [{ ...floorFacts.lines[0], unitPrice }],
        },
    });

function creditStub(): ApprovalKind {
    return {
        approvalType: 'credit.limit-exceeded',
        load: async (_c, orderId) => {
            const [o] = await dataSource.query(
                `SELECT "customFieldsUuid" u, "customFieldsApprovalstate" s FROM "order" WHERE id=$1`,
                [orderId],
            );
            return {
                required: true,
                orderId: Number(orderId),
                orderUuid: o.u,
                approvalState: o.s,
                facts: {},
            };
        },
        buildBody: (_f, version) => ({ approvalType: 'credit.limit-exceeded', version }),
        findUnrequested: async () => [],
    };
}

function requests(kinds: ApprovalKind[]): ExternalApprovalRequestService {
    const numbering = { next: async () => String(++seq).padStart(7, '0') };
    return new ExternalApprovalRequestService(
        connection as never,
        kinds,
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
        entities: [Order, ExternalApprovalRequest],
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
    await dataSource.query('TRUNCATE "order", external_approval_request RESTART IDENTITY');
});

const rowsOf = (uuid: string): Promise<Array<{ approvalType: string; version: number }>> =>
    dataSource.query(
        `SELECT "approvalType", version FROM external_approval_request WHERE "orderUuid"=$1 ORDER BY "approvalType", version`,
        [uuid],
    );

describe('floor request flow', () => {
    it('a second submit and concurrent calls give one request and one state change', async () => {
        const { id, uuid } = await seedOrder();
        const service = requests([floorKind(requestLoad())]);
        await Promise.all(Array.from({ length: 6 }, () => service.ensureRequested(ctx, id)));
        await service.ensureRequested(ctx, id);
        expect(await rowsOf(uuid)).toEqual([{ approvalType: FLOOR_APPROVAL_TYPE, version: 1 }]);
        expect((await stateOf(id)).s).toBe('AWAITING_APPROVAL');
    });

    it('a price change after the first request makes version 2', async () => {
        const { id, uuid } = await seedOrder();
        await requests([floorKind(requestLoad())]).ensureRequested(ctx, id);
        await requests([floorKind(requestLoad(9_000))]).ensureRequested(ctx, id);
        expect((await rowsOf(uuid)).map(r => r.version)).toEqual([1, 2]);
    });

    it('a manual price edit below the floor re-evaluates the order into one floor request', async () => {
        const { id, uuid } = await seedOrder();
        const kind = floorKind(requestLoad(100));
        const service = requests([kind]);
        const store = {
            read: async () => ({
                state: 'PaymentAuthorized',
                overLimitPlaced: false,
                approvalState: 'NOT_REQUIRED',
            }),
            inLock: async (_ctx: unknown, _id: unknown, work: (c: unknown) => unknown) => work(ctx),
        };
        const assessment = {
            stillExceeded: async () => false,
            plan: async () => ({ active: true, withdraw: ['credit.limit-exceeded'] }),
        };
        for (let i = 0; i < 2; i++) {
            expect(
                await reevaluateEditedOrder(
                    store as never,
                    assessment,
                    service,
                    { cancelOpen: async () => undefined },
                    {
                        renewHold: async () => undefined,
                        releaseUnlessTermWaits: async () => undefined,
                    },
                    ctx,
                    id,
                ),
            ).toBe('requested');
        }
        expect(await rowsOf(uuid)).toEqual([{ approvalType: FLOOR_APPROVAL_TYPE, version: 1 }]);
        expect((await stateOf(id)).s).toBe('AWAITING_APPROVAL');
    });

    it('an order over both limits gets two requests', async () => {
        const { id, uuid } = await seedOrder();
        await requests([creditStub(), floorKind(requestLoad())]).ensureRequested(ctx, id);
        expect(await rowsOf(uuid)).toEqual([
            { approvalType: 'credit.limit-exceeded', version: 1 },
            { approvalType: FLOOR_APPROVAL_TYPE, version: 1 },
        ]);
    });

    it('an order whose product has no ERP id is held for a manager with no request', async () => {
        const { id, uuid } = await seedOrder();
        const hold = (orderId: number): FloorLoad => ({
            outcome: 'decision',
            orderId,
            approvalState: 'NOT_REQUIRED',
            approvalReason: null,
            code: FLOOR_NO_PRODUCT_ID_CODE,
        });
        await requests([floorKind(hold)]).ensureRequested(ctx, id);
        expect(await rowsOf(uuid)).toEqual([]);
        expect(await stateOf(id)).toEqual({
            s: 'NEEDS_MANAGER_DECISION',
            r: FLOOR_NO_PRODUCT_ID_CODE,
        });
    });
});

describe('floor sweep candidates', () => {
    it('queues a request once for an old waiting order and skips ERP orders, cancelled and requested ones', async () => {
        const waiting = await seedOrder();
        const fromErp = await seedOrder(`"customFieldsErporderid" = 'erp-1'`);
        const external = await seedOrder(`"customFieldsIsexternal" = true`);
        const cancelled = await seedOrder(`state = 'Cancelled'`);
        const fresh = await seedOrder(`"updatedAt" = now()`);
        const kind = floorKind(requestLoad());
        const service = requests([kind]);
        const sweep = new RequestSweepService([kind], service, {
            create: async () => ctx,
        } as never);

        expect(await sweep.sweep()).toBe(1);
        expect(await sweep.sweep()).toBe(0);
        const swept = new Set(
            (await dataSource.query(`SELECT "orderId" FROM external_approval_request`)).map(
                (r: { orderId: number }) => r.orderId,
            ),
        );
        expect([...swept]).toEqual([waiting.id]);
        for (const skipped of [fromErp, external, cancelled, fresh]) {
            expect(swept.has(skipped.id)).toBe(false);
        }
    });
});

describe('holds in every approval state and long-held orders', () => {
    const noManager = (orderId: number): FloorLoad => ({
        outcome: 'decision',
        orderId,
        approvalState: 'NOT_REQUIRED',
        approvalReason: null,
        code: 'FLOOR_NO_MANAGER',
    });

    it('an approved credit with a floor hold is held for the manager, not approved', async () => {
        const { id, uuid } = await seedOrder();
        await requests([creditStub()]).ensureRequested(ctx, id);
        await dataSource.query(
            `UPDATE external_approval_request SET status = 'completed', outcome = 'approved' WHERE "orderUuid" = $1`,
            [uuid],
        );
        await dataSource.query(
            `UPDATE "order" SET "customFieldsApprovalstate" = 'APPROVED' WHERE id = $1`,
            [id],
        );
        await requests([creditStub(), floorKind(noManager)]).ensureRequested(ctx, id);
        expect(await stateOf(id)).toEqual({ s: 'NEEDS_MANAGER_DECISION', r: 'FLOOR_NO_MANAGER' });
    });

    it('withdrawing a kind in an edit leaves the aggregate of the others', async () => {
        const { id, uuid } = await seedOrder();
        await requests([creditStub()]).ensureRequested(ctx, id);
        await dataSource.query(
            `UPDATE external_approval_request SET "cancelKey" = gen_random_uuid(), "cancelReason" = 'edit' WHERE "orderUuid" = $1`,
            [uuid],
        );
        await requests([creditStub()]).ensureRequested(ctx, id, new Set(['credit.limit-exceeded']));
        expect(await stateOf(id)).toEqual({ s: 'NOT_REQUIRED', r: null });
    });

    it('a request that needs an order held for 30 days is still queued by the sweep', async () => {
        const old = await seedOrder(`"updatedAt" = now() - interval '30 days'`);
        const kind = floorKind(requestLoad());
        const sweep = new RequestSweepService([kind], requests([kind]), {
            create: async () => ctx,
        } as never);
        expect(await sweep.sweep()).toBe(1);
        expect(await rowsOf(old.uuid)).toEqual([{ approvalType: FLOOR_APPROVAL_TYPE, version: 1 }]);
    });
});
