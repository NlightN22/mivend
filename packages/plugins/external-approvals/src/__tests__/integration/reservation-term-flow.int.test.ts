import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AutoIncrementIdStrategy, Order } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    Reservation,
    ReservationTermApplyService,
    ReservationTermRequest,
    ReservationTermRequestPort,
} from '@mivend/plugin-reservation';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalReservationApprovalRequest } from '../../entities/external-reservation-approval-request.entity';
import { ReservationTermApprovalRequestService } from '../../reservation-term/reservation-term-request.service';
import { ReservationTermResultHandler } from '../../reservation-term/reservation-term-result.handler';
import { ReservationTermCancelService } from '../../reservation-term/reservation-term-cancel.service';
import { ReservationTermUrlResolver } from '../../reservation-term/reservation-term-url.resolver';
import { ReservationTermSenderService } from '../../reservation-term/reservation-term-sender.service';
import { approvalEvent, APPROVAL_ID } from '../fixtures/approval-event';

@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'varchar', default: 'PaymentSettled' }) state!: string;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
    @Column({ type: 'varchar', nullable: true, name: 'customFieldsCounterpartyid' })
    counterpartyRef!: string | null;
}

const ENTITIES = [
    Reservation,
    ReservationTermRequest,
    ExternalReservationApprovalRequest,
    ExternalApprovalResult,
];
const { schema, extra } = testSchemaOptions('external_reservation_term_flow');
const answer = { status: 201, body: {} as unknown };
let beforeAnswer: (() => Promise<void>) | null = null;
let dataSource: DataSource;
let requests: ReservationTermApprovalRequestService;
let sender: ReservationTermSenderService;
let results: ReservationTermResultHandler;
let cancels: ReservationTermCancelService;
let urls: ReservationTermUrlResolver;
const cancelCalls: string[] = [];

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [...ENTITIES, TestOrder],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE customer (id serial PRIMARY KEY, "customFieldsCounterpartyid" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE counterparty (id serial PRIMARY KEY, "erpId" varchar, "shortName" varchar, "legalName" varchar)`,
    );
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (entity === Order ? TestOrder : entity) as never),
    } as unknown as typeof base;
    const apply = new ReservationTermApplyService(
        connection,
        { publish: () => undefined } as never,
        { createHistoryEntryForOrder: async () => undefined } as never,
        {} as never,
        {} as never,
    );
    const port = new ReservationTermRequestPort();
    requests = new ReservationTermApprovalRequestService(connection, port, {
        instanceType: 'central',
        sourceId: 'mivend',
    });
    requests.onApplicationBootstrap();
    sender = new ReservationTermSenderService(
        connection,
        {
            createApproval: async () => {
                await beforeAnswer?.();
                return answer;
            },
        } as never,
        apply,
        { create: async () => ctx } as never,
    );
    results = new ReservationTermResultHandler(connection, apply);
    cancels = new ReservationTermCancelService(
        connection,
        {
            cancelApproval: async (approvalId: string) => {
                cancelCalls.push(approvalId);
                return { status: 200, body: { state: 'cancelled' } };
            },
        } as never,
        apply,
        { create: async () => ctx } as never,
        {} as never,
        { instanceType: 'central' },
    );
    urls = new ReservationTermUrlResolver(connection, {
        instanceType: 'central',
        baseUrl: 'https://approvals.example.com/api',
    });
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const target = new Date(Date.now() + 10 * 86_400_000);
let termId: number;
let termUuid: string;

beforeEach(async () => {
    beforeAnswer = null;
    cancelCalls.length = 0;
    answer.status = 201;
    answer.body = { approvalId: APPROVAL_ID, state: 'in-progress' };
    await dataSource.query(
        `TRUNCATE "order", customer, counterparty, reservation, reservation_term_request,
            external_reservation_approval_request, external_approval_result RESTART IDENTITY`,
    );
    await dataSource.query(
        `INSERT INTO counterparty ("erpId", "shortName") VALUES ('cp-1', 'Customer 1')`,
    );
    const order = await dataSource
        .getRepository(TestOrder)
        .save({ code: '1001', counterpartyRef: '1' });
    await dataSource.getRepository(Reservation).save(
        new Reservation({
            orderId: String(order.id),
            orderLineId: '1',
            productVariantId: '1',
            quantity: 1,
            status: 'active',
            reservedAt: new Date(),
            expiresAt: new Date(Date.now() + 86_400_000),
            stockLocationId: '1',
            creationMethod: 'manual',
            erpOperationId: randomUUID(),
        }),
    );
    const term = await dataSource.getRepository(ReservationTermRequest).save(
        new ReservationTermRequest({
            orderId: String(order.id),
            number: '1001-01',
            kind: 'extend',
            requestedDays: 9,
            totalDays: 10,
            currentExpiresAt: new Date(Date.now() + 86_400_000),
            targetExpiresAt: target,
            prepaid: false,
            justification: 'late delivery',
            requestedByAdministratorId: '7',
            initiatorErpId: 'staff-1',
        }),
    );
    termId = Number(term.id);
    termUuid = term.uuid;
    await requests.enqueue(ctx, termId);
});

const outbox = (): Promise<Array<Record<string, never>>> =>
    dataSource.query(`SELECT * FROM external_reservation_approval_request ORDER BY id`);
const term = (): Promise<ReservationTermRequest> =>
    dataSource.getRepository(ReservationTermRequest).findOneByOrFail({ id: termId });
const expiresAt = async (): Promise<number> =>
    (await dataSource.getRepository(Reservation).find())[0]!.expiresAt.getTime();
const result = (outcome: 'approved' | 'rejected', over = {}): string =>
    JSON.stringify(
        approvalEvent({
            entityId: termUuid,
            causationId: String((over as { key?: string }).key ?? ''),
            payload: { outcome },
            ...over,
        }),
    );

describe('reservation term approval flow (real Postgres)', () => {
    it('keeps one outbox row per version with the request facts', async () => {
        await requests.enqueue(ctx, termId);

        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            requestBody: {
                approvalType: 'reservation.extension',
                documentId: termUuid,
                documentNumber: '1001-01',
                counterparty: { id: 'cp-1', name: 'Customer 1' },
                reservationExtension: { requestedDays: 9, totalDays: 10, prepaid: false },
            },
        });
    });

    it('applies an automatic approval from its event, exactly once under double delivery', async () => {
        answer.body = { approvalId: APPROVAL_ID, state: 'approved', auto: true };
        await sender.processDue();
        expect((await term()).status).toBe('submitted');
        expect((await outbox())[0]).toMatchObject({ status: 'accepted' });
        const message = result('approved');

        const outcomes = await Promise.all([
            results.tryHandle(ctx, message),
            results.tryHandle(ctx, message),
        ]);

        expect(outcomes.sort()).toEqual(['applied', 'duplicate']);
        expect((await term()).applyOutcome).toBe('applied');
        expect(await expiresAt()).toBe(target.getTime());
    });

    it('applies a result that arrives before the create answer is recorded', async () => {
        beforeAnswer = async () => {
            const [row] = await outbox();
            await results.tryHandle(ctx, result('approved', { key: row!.idempotencyKey }));
        };

        await sender.processDue();

        expect((await term()).status).toBe('approved');
        expect((await outbox())[0]).toMatchObject({ status: 'completed', outcome: 'approved' });
        expect(await expiresAt()).toBe(target.getTime());
    });

    it('changes nothing on a rejection and ignores another version', async () => {
        await sender.processDue();
        const before = await expiresAt();

        expect(await results.tryHandle(ctx, result('approved', { entityVersion: 2 }))).toBe(
            'stale',
        );
        expect(await results.tryHandle(ctx, result('rejected'))).toBe('applied');

        expect((await term()).status).toBe('rejected');
        expect(await expiresAt()).toBe(before);
    });

    it('fails the document with the cap text when the service refuses the total', async () => {
        answer.status = 400;
        answer.body = {
            detail: 'total must not exceed 7 days',
            violations: [{ id: 'reservation.total-above-cap' }],
        };

        await sender.processDue();

        expect(await term()).toMatchObject({
            status: 'failed',
            failureCode: 'total-above-cap',
            statusReason: 'total must not exceed 7 days',
        });
    });

    it('keeps the request queued while the service is unreachable', async () => {
        answer.status = 503;
        answer.body = null;

        await sender.processDue();

        expect((await term()).status).toBe('submitted');
        expect((await outbox())[0]).toMatchObject({ status: 'queued', retryCount: 1 });
    });

    it('links the card of the current version once the service has answered with an id', async () => {
        expect(await urls.approvalUrl(ctx, await term())).toBeNull();

        await sender.processDue();

        expect(await urls.approvalUrl(ctx, await term())).toBe(
            `https://approvals.example.com/approvals/${APPROVAL_ID}`,
        );
    });

    it('a cancelled order ends a request that never left, with no call', async () => {
        expect(await cancels.cancelForOrder(ctx, (await term()).orderId)).toBe(true);

        await sender.processDue();
        await cancels.processDue();

        expect((await term()).status).toBe('cancelled');
        expect((await outbox())[0]).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        expect(cancelCalls).toEqual([]);
    });

    it('withdraws an accepted request once, also when the order cancel was missed', async () => {
        await sender.processDue();
        const before = await expiresAt();
        await dataSource.query(`UPDATE "order" SET state = 'Cancelled'`);

        await Promise.all([cancels.processDue(), cancels.processDue()]);
        await cancels.processDue();

        expect(cancelCalls).toEqual([APPROVAL_ID]);
        expect((await term()).status).toBe('cancelled');
        const [row] = await outbox();
        expect(row).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        const own = result('approved', {
            causationId: row!.cancelKey,
            eventType: 'approval.cancelled',
            payload: { outcome: 'cancelled' },
        });
        expect(await results.tryHandle(ctx, own)).toBe('applied');
        expect(await expiresAt()).toBe(before);
    });

    it('a late approval of a withdrawn request changes nothing', async () => {
        await sender.processDue();
        const before = await expiresAt();
        await cancels.cancelForOrder(ctx, (await term()).orderId);

        await results.tryHandle(ctx, result('approved'));

        expect((await term()).status).toBe('cancelled');
        expect(await expiresAt()).toBe(before);
    });
});
