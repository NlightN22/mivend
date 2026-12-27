import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import { IntegrationInboxService } from '../../../integration-inbox.service';
import type { InboundStream } from '../../../types';

// Real Postgres: the idle probe must never say "nothing" while a claim could take a row.
let dataSource: DataSource;
let inbox: IntegrationInboxService;
const { schema, extra } = testSchemaOptions('erp_integration_inbox_idle_probe');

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
    inbox = new IntegrationInboxService(createTestConnection(dataSource), {
        getLevels: () => new Map(),
    });
});

afterEach(async () => {
    await dataSource.getRepository(IntegrationInboxEvent).clear();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

let seq = 0;
async function seed(
    stream: string,
    status: string,
    eligibleOffset: string,
    updatedOffset = '0 seconds',
): Promise<void> {
    seq += 1;
    await dataSource.query(
        `INSERT INTO integration_inbox_event
           (stream, entity_id, version, source_event_id, payload, status, eligible_at, updated_at)
         VALUES ($1, $2, '1', $3, '{}', $4, now() + $5::interval, now() - $6::interval)`,
        [stream, `e-${seq}`, `s-${seq}`, status, eligibleOffset, updatedOffset],
    );
}

async function probeAndClaim(streams?: InboundStream[]): Promise<[boolean, number]> {
    const found = await inbox.hasClaimable(testRequestContext, streams);
    const claimed = (await inbox.claimBatch(testRequestContext, 20, streams)).length;
    return [found, claimed];
}

describe('inbox idle probe', () => {
    it('is idle on an empty table', async () => {
        expect(await probeAndClaim()).toEqual([false, 0]);
    });

    it('sees a due pending row and a due parked row', async () => {
        await seed('price', 'pending', '-1 minute');
        await seed('price', 'dependency_missing', '-1 minute');
        const [found, claimed] = await probeAndClaim(['price' as InboundStream]);
        expect(found).toBe(true);
        expect(claimed).toBeGreaterThan(0);
    });

    it('stays idle for a row backed off into the future, a fresh processing row and finished rows', async () => {
        await seed('price', 'pending', '1 hour');
        await seed('price', 'processing', '-1 minute');
        await seed('price', 'processed', '-1 minute');
        await seed('price', 'failed', '-1 minute');
        expect(await probeAndClaim(['price' as InboundStream])).toEqual([false, 0]);
    });

    it('sees a processing row that went stale', async () => {
        await seed('price', 'processing', '-1 hour', '1 hour');
        const [found, claimed] = await probeAndClaim(['price' as InboundStream]);
        expect(found).toBe(true);
        expect(claimed).toBe(1);
    });

    it('looks only at the lane streams it is given', async () => {
        await seed('price', 'pending', '-1 minute');
        expect(await probeAndClaim(['stock' as InboundStream])).toEqual([false, 0]);
        expect((await probeAndClaim())[0]).toBe(true);
    });
});
