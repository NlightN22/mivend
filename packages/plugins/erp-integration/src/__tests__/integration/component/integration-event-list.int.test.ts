import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    createTestConnection,
    testRequestContext,
} from 'shared';

import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import { IntegrationEventListService } from '../../../integration-event-list.service';
import { IntegrationInboxService } from '../../../integration-inbox.service';
import type { InboundStream } from '../../../types';

let dataSource: DataSource;
let inbox: IntegrationInboxService;
let lists: IntegrationEventListService;

const { schema, extra } = testSchemaOptions('erp_integration_event_lists');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [IntegrationInboxEvent, IntegrationOutboxEntry],
        synchronize: true,
    });
    await dataSource.initialize();
    inbox = new IntegrationInboxService(createTestConnection(dataSource));
    lists = new IntegrationEventListService(createTestConnection(dataSource));
});

afterEach(async () => {
    await dataSource.getRepository(IntegrationInboxEvent).clear();
    await dataSource.getRepository(IntegrationOutboxEntry).clear();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function seedInbox(
    stream: InboundStream,
    entityId: string,
    patch: Omit<Partial<IntegrationInboxEvent>, 'payload'>,
): Promise<number> {
    const row = await inbox.enqueue(testRequestContext, {
        stream,
        entityId,
        version: '1',
        sourceEventId: `evt-${stream}-${entityId}`,
        payload: { secret: 'must-not-leak' },
    });
    await dataSource.getRepository(IntegrationInboxEvent).update(row.id, patch);
    return row.id;
}

describe('listInboxIssues', () => {
    it('lists failed, replay_requested and no-op rows; pending, applied and resolved rows stay out', async () => {
        await seedInbox('bank', 'b-failed', { status: 'failed', lastError: 'boom', attempts: 3 });
        await seedInbox('bank', 'b-noop', {
            status: 'processed',
            outcome: 'noop',
            outcomeReason: 'no name',
        });
        await seedInbox('bank', 'b-pending', {});
        await seedInbox('bank', 'b-applied', { status: 'processed', outcome: 'applied' });
        await seedInbox('bank', 'b-resolved', { status: 'resolved' });
        await seedInbox('bank', 'b-replay', { status: 'replay_requested' });

        const { items, totalItems } = await lists.listInboxIssues(testRequestContext);

        expect(totalItems).toBe(3);
        expect(items.map(i => i.entityId).sort()).toEqual(['b-failed', 'b-noop', 'b-replay']);
        expect(items.every(i => !('payload' in i) || i.payload === undefined)).toBe(true);
    });

    it('filters by stream and by text with LIKE wildcards escaped, and sorts', async () => {
        await seedInbox('bank', '50%-e1', { status: 'failed' });
        await seedInbox('bank', '500-e2', { status: 'failed' });
        await seedInbox('unit', 'zz-e3', { status: 'failed' });

        const byStream = await lists.listInboxIssues(testRequestContext, {
            filter: { stream: { eq: 'unit' } },
        });
        expect(byStream.items.map(i => i.entityId)).toEqual(['zz-e3']);

        const byText = await lists.listInboxIssues(testRequestContext, {
            filter: { entityId: { contains: '50%' } },
        });
        expect(byText.items.map(i => i.entityId)).toEqual(['50%-e1']);

        const sorted = await lists.listInboxIssues(testRequestContext, {
            sort: { entityId: 'DESC' },
        });
        expect(sorted.items[0].entityId).toBe('zz-e3');
    });

    it('applies the dashboard search shape: filterOperator OR across fields', async () => {
        await seedInbox('bank', 'ware-id', { status: 'failed' });
        await seedInbox('warehouse', 'other', { status: 'failed' });
        await seedInbox('bank', 'none', { status: 'failed' });

        const { items } = await lists.listInboxIssues(testRequestContext, {
            filterOperator: 'OR',
            filter: { entityId: { contains: 'ware' }, stream: { contains: 'ware' } },
        });

        expect(items.map(i => i.entityId).sort()).toEqual(['other', 'ware-id']);
    });

    it('keeps dashboard column filters (_and) ANDed when a search term arrives with filterOperator OR', async () => {
        await seedInbox('bank', 'needle-bank', { status: 'failed', lastError: 'a' });
        await seedInbox('unit', 'needle-unit', { status: 'failed', lastError: 'a' });

        const { items } = await lists.listInboxIssues(testRequestContext, {
            filterOperator: 'OR',
            filter: {
                _and: [{ stream: { eq: 'bank' } }],
                entityId: { contains: 'needle' },
                stream: { contains: 'needle' },
            },
        });

        expect(items.map(i => i.entityId)).toEqual(['needle-bank']);
    });

    it('paginates server-side and reports the real total', async () => {
        for (let n = 0; n < 5; n++) await seedInbox('bank', `p${n}`, { status: 'failed' });

        const page = await lists.listInboxIssues(testRequestContext, {
            skip: 2,
            take: 2,
            sort: { entityId: 'ASC' },
        });

        expect(page.totalItems).toBe(5);
        expect(page.items.map(i => i.entityId)).toEqual(['p2', 'p3']);
    });

    it.each(['lastError', 'outcomeReason'])('refuses to filter on %s', async field => {
        await expect(
            lists.listInboxIssues(testRequestContext, { filter: { [field]: { contains: 'x' } } }),
        ).rejects.toThrow(`Cannot filter on "${field}"`);
    });

    it('rejects a filter on a column that is not whitelisted (payload)', async () => {
        await expect(
            lists.listInboxIssues(testRequestContext, { filter: { payload: { contains: 'x' } } }),
        ).rejects.toThrow('Cannot filter on "payload"');
    });
});

describe('listOutboxProblems', () => {
    async function seedOutbox(patch: Partial<IntegrationOutboxEntry>): Promise<void> {
        await dataSource.getRepository(IntegrationOutboxEntry).save({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: { orderId: 'order-1', secretLine: 'must-not-leak' },
            status: 'pending',
            ...patch,
        });
    }

    it('lists failed and skipped rows with the subject id and without the payload', async () => {
        await seedOutbox({ status: 'failed', lastError: 'broker down', retryCount: 4 });
        await seedOutbox({
            status: 'skipped',
            lastError: 'no organizationId',
            payload: { orderId: 'order-2' },
        });
        await seedOutbox({ status: 'pending' });
        await seedOutbox({ status: 'published' });
        await seedOutbox({ status: 'resolved' });

        const { items, totalItems } = await lists.listOutboxProblems(testRequestContext);

        expect(totalItems).toBe(2);
        expect(items.map(i => i.subjectId).sort()).toEqual(['order-1', 'order-2']);
        expect(JSON.stringify(items)).not.toContain('must-not-leak');
    });

    it('filters by status and event type', async () => {
        await seedOutbox({ status: 'failed' });
        await seedOutbox({ status: 'skipped' });

        const skipped = await lists.listOutboxProblems(testRequestContext, {
            filter: { status: { eq: 'skipped' } },
        });
        expect(skipped.items.map(i => i.status)).toEqual(['skipped']);

        const none = await lists.listOutboxProblems(testRequestContext, {
            filter: { eventType: { eq: 'other.type' } },
        });
        expect(none.totalItems).toBe(0);
    });
});
