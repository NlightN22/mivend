import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InboxExpiryState } from '../../../entities/inbox-expiry-state.entity';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import { EXPIRY_SLICE_SQL } from '../../../integration-inbox-expiry.service';
import { VERSION_GUARDED_STREAMS } from '../../../reconciled-streams';
import {
    INBOX_DEDUP_HORIZON_DAYS,
    INBOX_EXPIRY_SLICE_SIZE,
    INBOX_FLOOR_RETENTION_DAYS,
} from '../../../types';

interface PlanNode {
    'Rows Removed by Join Filter'?: number;
    'Actual Loops': number;
    Plans?: PlanNode[];
}

const { schema, extra } = testSchemaOptions('erp_integration_inbox_expiry_plan');
let dataSource: DataSource;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [InboxExpiryState, IntegrationInboxEvent],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "order" (id serial PRIMARY KEY, "customFieldsErporderid" varchar,
            "customFieldsErpchangedversion" varchar, "customFieldsErpstateversion" varchar)`,
    );
    await dataSource.query(
        `INSERT INTO integration_inbox_event (stream, entity_id, version, source_event_id, payload, status, created_at)
         SELECT 'stock', 'e' || g, '1', 'evt-' || g, '{}'::jsonb, 'processed', now() - interval '10 days'
           FROM generate_series(1, $1) g`,
        [INBOX_EXPIRY_SLICE_SIZE],
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const discarded = (node: PlanNode): number =>
    (node['Rows Removed by Join Filter'] ?? 0) * node['Actual Loops'] +
    (node.Plans ?? []).reduce((sum, child) => sum + discarded(child), 0);

describe('inbox expiry slice plan (integration, real Postgres)', () => {
    it('does not compare every candidate of a full slice with every entity', async () => {
        const runner = dataSource.createQueryRunner();
        await runner.startTransaction();
        try {
            const [row] = await runner.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${EXPIRY_SLICE_SQL}`, [
                '0',
                INBOX_EXPIRY_SLICE_SIZE,
                INBOX_DEDUP_HORIZON_DAYS,
                VERSION_GUARDED_STREAMS,
                INBOX_FLOOR_RETENTION_DAYS,
            ]);
            const plan = (row['QUERY PLAN'] as Array<{ Plan: PlanNode }>)[0].Plan;
            expect(discarded(plan)).toBeLessThan(INBOX_EXPIRY_SLICE_SIZE * 10);
        } finally {
            await runner.rollbackTransaction();
            await runner.release();
        }
    }, 60_000);
});
