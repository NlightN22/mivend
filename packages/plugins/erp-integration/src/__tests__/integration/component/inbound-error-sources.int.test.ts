import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { DataSource } from 'typeorm';
import {
    ApprovalInboundErrorProvider,
    ExternalApprovalResult,
} from '@mivend/plugin-external-approvals';
import {
    createTestConnection,
    createTestSchema,
    registerInboundErrorProvider,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import { IntegrationEventListService } from '../../../integration-event-list.service';

let dataSource: DataSource;
let lists: IntegrationEventListService;

const { schema, extra } = testSchemaOptions('erp_inbound_error_sources');

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [ExternalApprovalResult]);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [IntegrationInboxEvent, IntegrationOutboxEntry, ExternalApprovalResult],
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    lists = new IntegrationEventListService(connection);
    registerInboundErrorProvider(new ApprovalInboundErrorProvider(connection));
});

afterEach(async () => {
    await dataSource.query('DELETE FROM integration_inbox_event');
    await dataSource.query('DELETE FROM external_approval_result');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function erpFailed(entityId: string, ageSeconds: number): Promise<void> {
    await dataSource.query(
        `INSERT INTO integration_inbox_event (stream, entity_id, version, source_event_id, payload, status, created_at, updated_at)
         VALUES ('bank', $1, '1', $1, '{}'::jsonb, 'failed', now(), now() - make_interval(secs => $2))`,
        [entityId, ageSeconds],
    );
}

async function approval(
    approvalId: string,
    status: string,
    ageSeconds: number,
    createdAgeDays = 0,
): Promise<void> {
    await dataSource.query(
        `INSERT INTO external_approval_result (uuid, "eventId", "approvalId", "eventType", outcome, status, reason, "receivedAt", "createdAt", "updatedAt")
         VALUES (gen_random_uuid(), $1, $1, 'approval.completed', 'rejected', $2, 'bad payload', now() - make_interval(secs => $3),
                 now() - make_interval(days => $4), now())`,
        [approvalId, status, ageSeconds, createdAgeDays],
    );
}

describe('inbound errors list with a registered provider', () => {
    it('lists erp rows and rejected approval results, newest first, and drops other statuses and old rows', async () => {
        await erpFailed('b1', 300);
        await approval('a-rejected', 'rejected', 100);
        await approval('a-applied', 'applied', 50);
        await approval('a-foreign', 'foreign', 40);
        await approval('a-old', 'rejected', 10, 8);

        const { items, totalItems } = await lists.listInboxIssues(testRequestContext);

        expect(items.map(i => i.entityId)).toEqual(['a-rejected', 'b1']);
        expect(totalItems).toBe(2);
        expect(items[0]).toMatchObject({
            source: 'approvals',
            stream: 'approval.completed',
            status: 'rejected',
            lastError: 'bad payload',
            replayable: false,
            dismissable: false,
        });
        expect(items[1]).toMatchObject({ source: 'erp', replayable: true, dismissable: true });
    });

    it('filters by source and by the shared columns', async () => {
        await erpFailed('b1', 300);
        await approval('a1', 'rejected', 100);

        const approvals = await lists.listInboxIssues(testRequestContext, {
            filter: { source: { eq: 'approvals' } },
        });
        const erp = await lists.listInboxIssues(testRequestContext, {
            filter: { _and: [{ source: { in: ['erp'] } }] },
        });
        const byStatus = await lists.listInboxIssues(testRequestContext, {
            filter: { status: { eq: 'rejected' } },
        });

        expect(approvals.items.map(i => i.entityId)).toEqual(['a1']);
        expect(erp.items.map(i => i.entityId)).toEqual(['b1']);
        expect(byStatus.items.map(i => i.entityId)).toEqual(['a1']);
        expect(approvals.totalItems).toBe(1);
    });

    it('pages the merged list server-side in the requested order with the combined total', async () => {
        for (let n = 0; n < 3; n++) await erpFailed(`e${n}`, 1000 + n);
        for (let n = 0; n < 3; n++) await approval(`a${n}`, 'rejected', 10 + n);

        const first = await lists.listInboxIssues(testRequestContext, { skip: 0, take: 4 });
        const second = await lists.listInboxIssues(testRequestContext, { skip: 4, take: 4 });
        const byId = await lists.listInboxIssues(testRequestContext, {
            sort: { entityId: 'ASC' },
            skip: 1,
            take: 2,
        });

        expect(first.items.map(i => i.entityId)).toEqual(['a0', 'a1', 'a2', 'e0']);
        expect(second.items.map(i => i.entityId)).toEqual(['e1', 'e2']);
        expect(first.totalItems).toBe(6);
        expect(byId.items.map(i => i.entityId)).toEqual(['a1', 'a2']);
    });
});
