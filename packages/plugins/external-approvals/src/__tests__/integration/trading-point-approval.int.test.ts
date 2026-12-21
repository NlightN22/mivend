import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource, EntitySchema } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ExternalTradingPointApprovalRequest } from '../../entities/external-trading-point-approval-request.entity';
import { TradingPointApprovalRequestService } from '../../trading-point/trading-point-request.service';

// VendureEntity needs bootstrap() for its id column, so the insert goes through a table-shaped stand-in.
const RequestRow = new EntitySchema({
    name: 'external_trading_point_approval_request',
    columns: {
        id: { type: 'int', primary: true, generated: true },
        uuid: { type: 'uuid' },
        changeId: { type: 'int' },
        documentUuid: { type: 'uuid' },
        requestBody: { type: 'jsonb' },
        idempotencyKey: { type: 'uuid' },
        status: { type: 'varchar' },
        approvalId: { type: 'varchar', nullable: true },
        sentAt: { type: 'timestamptz', nullable: true },
        outcome: { type: 'varchar', nullable: true },
        completedAt: { type: 'timestamptz', nullable: true },
        retryCount: { type: 'int', default: 0 },
        firstFailedAt: { type: 'timestamptz', nullable: true },
        updatedAt: { type: 'timestamptz', default: () => 'now()' },
        nextRetryAt: { type: 'timestamptz', nullable: true },
    },
    indices: [{ columns: ['changeId'], unique: true }],
});

const { schema, extra } = testSchemaOptions('trading_point_approval');
const decide = vi.fn();
const send = vi.fn();
let dataSource: DataSource;
let service: TradingPointApprovalRequestService;
const ctx = {} as RequestContext;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [RequestRow],
    });
    await dataSource.initialize();
    for (const sql of [
        `CREATE TABLE trading_point_change (id serial PRIMARY KEY, uuid uuid DEFAULT gen_random_uuid(),
            "tradingPointId" varchar, "counterpartyId" varchar, payload text, status varchar, "requestedByUserId" varchar)`,
        `CREATE TABLE trading_point (id serial PRIMARY KEY, uuid varchar, name varchar, address varchar,
            latitude float, longitude float, "workingHours" varchar)`,
        `CREATE TABLE contact_person (id serial PRIMARY KEY, "tradingPointId" int, name varchar, phone varchar, "isPrimary" boolean)`,
        `CREATE TABLE counterparty (id serial PRIMARY KEY, "erpId" varchar, "shortName" varchar, "legalName" varchar,
            "managerErpId" varchar, "assignedManagerId" varchar)`,
        `CREATE TABLE customer (id serial PRIMARY KEY, "userId" int, "firstName" varchar, "lastName" varchar, "deletedAt" timestamp)`,
    ]) {
        await dataSource.query(sql);
    }
    await dataSource.synchronize();
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: { em?: DataSource['manager'] }, entity: unknown) =>
            entity === ExternalTradingPointApprovalRequest
                ? (c.em ?? dataSource.manager).getRepository(RequestRow)
                : base.getRepository(c as never, entity as never),
    } as unknown as TransactionalConnection;
    service = new TradingPointApprovalRequestService(
        connection,
        { decide } as never,
        { send } as never,
        { instanceType: 'central' } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    vi.clearAllMocks();
    await dataSource.query(
        `TRUNCATE external_trading_point_approval_request, trading_point_change, contact_person,
            trading_point, counterparty RESTART IDENTITY`,
    );
    await dataSource.query(
        `INSERT INTO counterparty ("erpId", "legalName", "managerErpId", "assignedManagerId") VALUES ('c-1', 'Client', 'm-1', '4')`,
    );
    await dataSource.query(
        `INSERT INTO trading_point (uuid, name, address, latitude, longitude) VALUES ('p-1', 'Site', 'Test Street 1', 1, 2)`,
    );
});

const propose = (name: string, status = 'pending'): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO trading_point_change ("tradingPointId", "counterpartyId", payload, status) VALUES ('1', '1', $1, $2)`,
        [
            JSON.stringify({
                name,
                address: 'Test Street 1',
                latitude: 1,
                longitude: 2,
                workingHours: null,
            }),
            status,
        ],
    );
const requests = (): Promise<Array<{ status: string; outcome: string | null }>> =>
    dataSource.query(
        `SELECT status, outcome FROM external_trading_point_approval_request ORDER BY id`,
    );

describe('TradingPointApprovalRequestService (real Postgres)', () => {
    it('queues one request per pending change and notifies the manager once', async () => {
        await propose('Shop');

        await Promise.all([service.sweep(ctx), service.sweep(ctx)]);
        await service.sweep(ctx);

        expect(await requests()).toHaveLength(1);
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][1]).toMatchObject({
            recipientType: 'administrator',
            recipientId: '4',
        });
    });

    it('applies a proposal that changes nothing without asking anybody', async () => {
        await propose('Site');

        await service.sweep(ctx);

        expect(await requests()).toHaveLength(0);
        expect(decide).toHaveBeenCalledWith(ctx, { changeId: 1, approved: true });
    });

    it('ends the unsent request of a superseded change and queues the newer one', async () => {
        await propose('First');
        await service.sweep(ctx);
        await dataSource.query(`UPDATE trading_point_change SET status = 'rejected'`);
        await propose('Second');

        await service.sweep(ctx);

        expect(await requests()).toEqual([
            { status: 'completed', outcome: 'cancelled' },
            { status: 'queued', outcome: null },
        ]);
    });

    it('keeps queueing the other changes when one of them throws', async () => {
        await dataSource.query(
            `INSERT INTO trading_point (uuid, name, address, latitude, longitude) VALUES ('p-2', 'Depot', 'Test Street 1', 1, 2)`,
        );
        await propose('Site');
        await dataSource.query(
            `INSERT INTO trading_point_change ("tradingPointId", "counterpartyId", payload, status)
             SELECT '2', "counterpartyId", payload, status FROM trading_point_change`,
        );
        decide.mockRejectedValueOnce(new Error('invalid patch'));

        await service.sweep(ctx);

        expect(await requests()).toHaveLength(1);
    });

    it('does not end locally a superseded request whose send outcome is unknown', async () => {
        await propose('First');
        await service.sweep(ctx);
        await dataSource.query(
            `UPDATE external_trading_point_approval_request SET "retryCount" = 1`,
        );
        await dataSource.query(`UPDATE trading_point_change SET status = 'rejected'`);

        await service.sweep(ctx);

        expect(await requests()).toEqual([{ status: 'queued', outcome: null }]);
    });
});
