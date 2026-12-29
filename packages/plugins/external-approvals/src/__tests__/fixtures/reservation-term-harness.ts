import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach } from 'vitest';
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
import type { TransactionalConnection } from '@vendure/core';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalReservationApprovalRequest } from '../../entities/external-reservation-approval-request.entity';
import { ReservationTermApprovalRequestService } from '../../reservation-term/reservation-term-request.service';
import { ReservationTermResultHandler } from '../../reservation-term/reservation-term-result.handler';
import { ReservationTermCancelService } from '../../reservation-term/reservation-term-cancel.service';
import { ReservationTermUrlResolver } from '../../reservation-term/reservation-term-url.resolver';
import { ReservationTermSenderService } from '../../reservation-term/reservation-term-sender.service';
import { approvalEvent, APPROVAL_ID } from './approval-event';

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
export const answer = { status: 201, body: {} as unknown };
export const hooks: { beforeAnswer: (() => Promise<void>) | null } = { beforeAnswer: null };
export let dataSource: DataSource;
export let connection: TransactionalConnection;
export let port: ReservationTermRequestPort;
export let requests: ReservationTermApprovalRequestService;
export let sender: ReservationTermSenderService;
export let results: ReservationTermResultHandler;
export let cancels: ReservationTermCancelService;
export let urls: ReservationTermUrlResolver;
export const cancelCalls: string[] = [];

export function useReservationTermHarness(name: string): void {
    const { schema, extra } = testSchemaOptions(name);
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
            `CREATE TABLE counterparty (id serial PRIMARY KEY, "erpId" varchar, "shortName" varchar, "legalName" varchar, "managerErpId" varchar)`,
        );
        const base = createTestConnection(dataSource);
        connection = {
            withTransaction: base.withTransaction.bind(base),
            getRepository: (c: never, entity: unknown) =>
                base.getRepository(c, (entity === Order ? TestOrder : entity) as never),
        } as unknown as TransactionalConnection;
        const apply = new ReservationTermApplyService(
            connection,
            { publish: () => undefined } as never,
            { createHistoryEntryForOrder: async () => undefined } as never,
            {} as never,
            {} as never,
        );
        port = new ReservationTermRequestPort();
        requests = new ReservationTermApprovalRequestService(connection, port, {
            instanceType: 'central',
            sourceId: 'mivend',
        });
        requests.onApplicationBootstrap();
        sender = new ReservationTermSenderService(
            connection,
            {
                createApproval: async () => {
                    await hooks.beforeAnswer?.();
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

    beforeEach(async () => {
        hooks.beforeAnswer = null;
        cancelCalls.length = 0;
        answer.status = 201;
        answer.body = { approvalId: APPROVAL_ID, state: 'in-progress' };
        await dataSource.query(
            `TRUNCATE "order", customer, counterparty, reservation, reservation_term_request,
            external_reservation_approval_request, external_approval_result RESTART IDENTITY`,
        );
        await dataSource.query(
            `INSERT INTO counterparty ("erpId", "shortName", "managerErpId") VALUES ('cp-1', 'Customer 1', 'mgr-1')`,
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
}

export const target = new Date(Date.now() + 10 * 86_400_000);
export let termId: number;
export let termUuid: string;

export const outbox = (): Promise<Array<Record<string, never>>> =>
    dataSource.query(`SELECT * FROM external_reservation_approval_request ORDER BY id`);
export const term = (): Promise<ReservationTermRequest> =>
    dataSource.getRepository(ReservationTermRequest).findOneByOrFail({ id: termId });
export const expiresAt = async (): Promise<number> =>
    (await dataSource.getRepository(Reservation).find())[0]!.expiresAt.getTime();
export const result = (outcome: 'approved' | 'rejected', over = {}): string =>
    JSON.stringify(
        approvalEvent({
            entityId: termUuid,
            causationId: String((over as { key?: string }).key ?? ''),
            payload: { outcome },
            ...over,
        }),
    );
