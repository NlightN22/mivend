import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty } from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    Territory,
    TerritoryMember,
    TerritoryTransferApplyService,
    TerritoryTransferRequest,
    TransferRequestPort,
} from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalTransferApprovalRequest } from '../../entities/external-transfer-approval-request.entity';
import { TransferApprovalRequestService } from '../../transfer/transfer-approval-request.service';
import { TransferResultHandler } from '../../transfer/transfer-result.handler';
import { approvalEvent, IDEMPOTENCY_KEY } from '../fixtures/approval-event';

// Real Postgres: the unique document version, the channel lock and the status guard decide who wins when requests or results race.
let dataSource: DataSource;
let requests: TransferApprovalRequestService;
let results: TransferResultHandler;
let port: TransferRequestPort;

const { schema, extra } = testSchemaOptions('external_transfer_approvals');
const ctx = testRequestContext;
const ENTITIES = [
    SalesChannel,
    Territory,
    TerritoryMember,
    TerritoryTransferRequest,
    Counterparty,
    ExternalTransferApprovalRequest,
    ExternalApprovalResult,
];

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    port = new TransferRequestPort();
    requests = new TransferApprovalRequestService(connection, port, {
        instanceType: 'central',
        sourceId: 'mivend',
    });
    requests.onApplicationBootstrap();
    results = new TransferResultHandler(connection, new TerritoryTransferApplyService(connection));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

interface Seed {
    transferId: number;
    transferUuid: string;
    counterpartyId: number;
    fromId: number;
    toId: number;
}

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE territory_transfer_request, territory_member, territory, sales_channel, counterparty,
         external_transfer_approval_request, external_approval_result RESTART IDENTITY CASCADE`,
    );
});

async function submittedTransfer(): Promise<Seed> {
    const channel = await dataSource
        .getRepository(SalesChannel)
        .save(new SalesChannel({ name: 'b2b', active: true }));
    const make = (name: string, head: string): Promise<Territory> =>
        dataSource.getRepository(Territory).save(
            new Territory({
                name,
                departmentErpId: 'dept-1',
                channelId: Number(channel.id),
                headAdministratorId: head,
            }),
        );
    const from = await make('From', '1');
    const to = await make('To', '2');
    const cp = await dataSource.getRepository(Counterparty).save(
        new Counterparty({
            erpId: 'cp-1',
            legalName: 'Legal 1',
            shortName: 'Short 1',
            isActive: true,
        } as never),
    );
    await dataSource.getRepository(TerritoryMember).save(
        new TerritoryMember({
            territoryId: Number(from.id),
            counterpartyId: Number(cp.id),
            channelId: Number(channel.id),
            validFrom: '2026-01-01',
            validTo: null,
        }),
    );
    const transfer = await dataSource.getRepository(TerritoryTransferRequest).save(
        new TerritoryTransferRequest({
            number: '0010000001',
            fromTerritoryId: Number(from.id),
            toTerritoryId: Number(to.id),
            channelId: Number(channel.id),
            counterparties: [{ counterpartyId: Number(cp.id), erpId: 'cp-1', name: 'Short 1' }],
            reason: 'Rebalance',
            effectiveDate: '2099-01-01',
            status: 'submitted',
            requiresApproval: true,
            version: 1,
            initiatorAdministratorId: '1',
            initiatorErpId: 'erp-1',
            receivingHeadAdministratorId: '2',
            receivingHeadErpId: 'erp-2',
        }),
    );
    return {
        transferId: Number(transfer.id),
        transferUuid: transfer.uuid,
        counterpartyId: Number(cp.id),
        fromId: Number(from.id),
        toId: Number(to.id),
    };
}

const outbox = (): Promise<
    Array<{ status: string; cancelRequestedAt: Date | null; outcome: string | null }>
> =>
    dataSource.query(
        `SELECT status, "cancelRequestedAt", outcome FROM external_transfer_approval_request ORDER BY id`,
    );
const transferStatus = async (id: number): Promise<string> =>
    (await dataSource.query(`SELECT status FROM territory_transfer_request WHERE id = $1`, [id]))[0]
        .status;
const openTerritory = async (cp: number): Promise<number> =>
    (
        await dataSource.query(
            `SELECT "territoryId" FROM territory_member WHERE "counterpartyId" = $1 AND "validTo" IS NULL`,
            [cp],
        )
    )[0].territoryId;

async function accepted(): Promise<Seed & { key: string }> {
    const seed = await submittedTransfer();
    await requests.enqueue(ctx, seed.transferId);
    await dataSource.query(
        `UPDATE external_transfer_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        ['6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f', IDEMPOTENCY_KEY],
    );
    return { ...seed, key: IDEMPOTENCY_KEY };
}

const resultFor = (
    seed: Seed,
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled',
    over = {},
): string =>
    JSON.stringify(approvalEvent({ entityId: seed.transferUuid, payload: { outcome }, ...over }));

describe('requesting an approval for a transfer', () => {
    it('queues one request keyed by the transfer uuid and version, without a currency', async () => {
        const seed = await submittedTransfer();
        await requests.enqueue(ctx, seed.transferId);
        await requests.enqueue(ctx, seed.transferId);
        expect(await outbox()).toHaveLength(1);
        const [{ requestBody }] = await dataSource.query(
            `SELECT "requestBody" FROM external_transfer_approval_request`,
        );
        expect(requestBody).toMatchObject({
            approvalType: 'territory.transfer',
            documentId: seed.transferUuid,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'erp-1' },
            participants: { receivingHead: { system: 'erp', id: 'erp-2' } },
        });
        expect(requestBody).not.toHaveProperty('currency');
        expect(requestBody.territoryTransfer.counterparties).toEqual([
            { id: 'cp-1', name: 'Short 1' },
        ]);
    });

    it('creates exactly one row when enqueued twice at once, and is reached through the port', async () => {
        const seed = await submittedTransfer();
        await Promise.all([
            requests.enqueue(ctx, seed.transferId),
            port.enqueue(ctx, seed.transferId),
        ]);
        expect(await outbox()).toHaveLength(1);
    });

    it('refuses a transfer that is not submitted', async () => {
        const seed = await submittedTransfer();
        await dataSource.query(`UPDATE territory_transfer_request SET status = 'draft'`);
        await expect(requests.enqueue(ctx, seed.transferId)).rejects.toThrow(/not submitted/);
        expect(await outbox()).toHaveLength(0);
    });
});

describe('withdrawing a request', () => {
    it('closes a request that never left without a call', async () => {
        const seed = await submittedTransfer();
        await requests.enqueue(ctx, seed.transferId);
        await port.cancel(ctx, seed.transferId);
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'cancelled' }]);
    });

    it('marks a request the service already knows for the cancel call', async () => {
        const seed = await accepted();
        await port.cancel(ctx, seed.transferId);
        const [row] = await outbox();
        expect(row.status).toBe('accepted');
        expect(row.cancelRequestedAt).not.toBeNull();
    });
});

describe('applying the result', () => {
    it('moves the counterparty on approved, once, and stores a redelivery as a duplicate', async () => {
        const seed = await accepted();
        const message = resultFor(seed, 'approved');
        expect(await results.tryHandle(ctx, message)).toBe('applied');
        expect(await results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await transferStatus(seed.transferId)).toBe('approved');
        expect(await openTerritory(seed.counterpartyId)).toBe(seed.toId);
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'approved' }]);
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        'leaves the members untouched on %s',
        async outcome => {
            const seed = await accepted();
            expect(await results.tryHandle(ctx, resultFor(seed, outcome))).toBe('applied');
            expect(await transferStatus(seed.transferId)).toBe(outcome);
            expect(await openTerritory(seed.counterpartyId)).toBe(seed.fromId);
        },
    );

    it('stores a result for another version or document as stale and changes nothing', async () => {
        const seed = await accepted();
        expect(
            await results.tryHandle(ctx, resultFor(seed, 'approved', { entityVersion: 2 })),
        ).toBe('stale');
        expect(
            await results.tryHandle(ctx, resultFor(seed, 'approved', { entityId: randomUUID() })),
        ).toBe('stale');
        expect(await transferStatus(seed.transferId)).toBe('submitted');
    });

    it('a result after the author withdrew the request is stale and moves nobody', async () => {
        const seed = await accepted();
        await dataSource.query(`UPDATE territory_transfer_request SET status = 'cancelled'`);
        expect(await results.tryHandle(ctx, resultFor(seed, 'approved'))).toBe('stale');
        expect(await openTerritory(seed.counterpartyId)).toBe(seed.fromId);
    });

    it('finds the request by the cancel key, so the result of our own cancel is not unknown', async () => {
        const seed = await accepted();
        const cancelKey = randomUUID();
        await dataSource.query(
            `UPDATE external_transfer_approval_request SET "cancelKey" = $1, "cancelRequestedAt" = now(), "approvalId" = NULL`,
            [cancelKey],
        );
        const message = resultFor(seed, 'cancelled', {
            causationId: cancelKey,
            payload: { approvalId: randomUUID(), outcome: 'cancelled' },
        });
        expect(await results.tryHandle(ctx, message)).toBe('applied');
        expect(await transferStatus(seed.transferId)).toBe('cancelled');
    });

    it('leaves a message of another approval to the other handlers', async () => {
        await accepted();
        const other = JSON.stringify(
            approvalEvent({ payload: { approvalId: randomUUID() }, causationId: randomUUID() }),
        );
        expect(await results.tryHandle(ctx, other)).toBeNull();
    });
});
