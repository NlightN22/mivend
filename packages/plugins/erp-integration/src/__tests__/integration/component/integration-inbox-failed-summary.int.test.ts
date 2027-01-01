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
import { IntegrationInboxHealthService } from '../../../integration-inbox-health.service';
import { IntegrationInboxService } from '../../../integration-inbox.service';

let dataSource: DataSource;
let inbox: IntegrationInboxService;
let health: IntegrationInboxHealthService;

const { schema, extra } = testSchemaOptions('erp_integration_inbox_failed_summary');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [IntegrationInboxEvent],
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    inbox = new IntegrationInboxService(connection);
    health = new IntegrationInboxHealthService(connection);
});

afterEach(async () => {
    await dataSource.getRepository(IntegrationInboxEvent).clear();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function seed(
    stream: 'product' | 'bank',
    key: string,
    status: string,
    firstFailedDaysAgo: number | null,
    updatedDaysAgo: number,
): Promise<void> {
    const row = await inbox.enqueue(testRequestContext, {
        stream,
        entityId: key,
        version: '1',
        sourceEventId: `evt-${key}`,
        payload: {},
    });
    await dataSource.query(
        `UPDATE integration_inbox_event
         SET status = $2,
             first_failed_at = CASE WHEN $3::int IS NULL THEN NULL ELSE now() - make_interval(days => $3::int) END,
             updated_at = now() - make_interval(days => $4::int)
         WHERE id = $1`,
        [row.id, status, firstFailedDaysAgo, updatedDaysAgo],
    );
}

describe('getFailedSummaryByStream and findFailed', () => {
    it('counts only failed rows per stream with the oldest first failure', async () => {
        await seed('product', 'a', 'failed', 84, 1);
        await seed('product', 'b', 'failed', 3, 2);
        await seed('product', 'c', 'processed', 200, 2);
        await seed('bank', 'd', 'failed', 5, 0);

        const summary = await health.getFailedSummaryByStream(testRequestContext);

        expect(summary.map(s => s.stream)).toEqual(['bank', 'product']);
        const product = summary.find(s => s.stream === 'product')!;
        expect(product.failedCount).toBe(2);
        const ageDays = (Date.now() - product.oldestFailedAt!.getTime()) / 86_400_000;
        expect(Math.round(ageDays)).toBe(84);
    });

    it('returns a null oldest failure when no failed row has a first failure date', async () => {
        await seed('product', 'a', 'failed', null, 1);

        const [entry] = await health.getFailedSummaryByStream(testRequestContext);

        expect(entry).toMatchObject({ stream: 'product', failedCount: 1, oldestFailedAt: null });
    });

    it('returns nothing when no row failed', async () => {
        await seed('product', 'a', 'pending', null, 1);

        expect(await health.getFailedSummaryByStream(testRequestContext)).toEqual([]);
    });

    it('lists failed rows by last attempt, newest first, with a null first failure kept', async () => {
        await seed('product', 'old', 'failed', 90, 10);
        await seed('product', 'new', 'failed', 90, 0);
        await seed('bank', 'mid', 'failed', null, 5);

        const page = await inbox.findFailed(testRequestContext, { take: 10 });

        expect(page.items.map(r => r.entityId)).toEqual(['new', 'mid', 'old']);
        expect(page.items[1].firstFailedAt).toBeNull();
        expect(page.totalItems).toBe(3);
    });
});
