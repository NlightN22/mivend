import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContextService } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { ExternalTransferApprovalRequest } from '../../entities/external-transfer-approval-request.entity';
import { TransferCancelSenderService } from '../../transfer/transfer-cancel-sender.service';

// Real Postgres: the claim is an UPDATE ... RETURNING whose driver result shape once made the attempt count NaN.
let dataSource: DataSource;
let sender: TransferCancelSenderService;
const cancelApproval = vi.fn();

const { schema, extra } = testSchemaOptions('external_transfer_cancel_sender');
const ENTITIES = [ExternalTransferApprovalRequest];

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
    sender = new TransferCancelSenderService(
        createTestConnection(dataSource),
        { cancelApproval } as unknown as ApprovalsClient,
        { create: async () => testRequestContext } as unknown as RequestContextService,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    cancelApproval.mockReset();
    await dataSource.query('DELETE FROM external_transfer_approval_request');
});

const queueCancel = (): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO external_transfer_approval_request
           (uuid, "transferId", "documentUuid", "documentVersion", "requestBody", "idempotencyKey", status,
            "approvalId", "cancelRequestedAt", "cancelKey", "cancelNextAt")
         VALUES ($5, 1, $1, 1, '{}', $2, 'accepted', $3, now(), $4, now() - interval '1 minute')`,
        [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()],
    );

const state = (): Promise<Array<{ cancelAttempts: number; cancelSentAt: Date | null }>> =>
    dataSource.query(
        `SELECT "cancelAttempts", "cancelSentAt" FROM external_transfer_approval_request`,
    );

describe('sending withdrawn transfer requests', () => {
    it('claims a due cancel, calls the service and counts the attempt', async () => {
        await queueCancel();
        cancelApproval.mockResolvedValue({ status: 200 });
        expect(await sender.processDue()).toEqual({ claimed: 1 });
        const [row] = await state();
        expect(row.cancelAttempts).toBe(1);
        expect(row.cancelSentAt).not.toBeNull();
    });

    it('counts a failed call as an attempt and keeps the cancel open', async () => {
        await queueCancel();
        cancelApproval.mockResolvedValue({ status: 503 });
        await sender.processDue();
        const [row] = await state();
        expect(row.cancelAttempts).toBe(1);
        expect(row.cancelSentAt).toBeNull();
    });

    it('claims nothing when no cancel is due', async () => {
        expect(await sender.processDue()).toEqual({ claimed: 0 });
        expect(cancelApproval).not.toHaveBeenCalled();
    });
});
