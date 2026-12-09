import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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
import { IntegrationInboxService } from '../../../integration-inbox.service';
import { deliverSyntheticMessages } from '../../../synthetic-inbox';
import { makeInboxProcessor } from './inbox-processor-helpers';

let dataSource: DataSource;
let inbox: IntegrationInboxService;
const { schema, extra } = testSchemaOptions('erp_integration_synthetic_inbox');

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
    inbox = new IntegrationInboxService(createTestConnection(dataSource));
});

afterEach(async () => {
    await dataSource.getRepository(IntegrationInboxEvent).clear();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('deliverSyntheticMessages (component)', () => {
    const message = {
        stream: 'warehouse',
        entityId: 'wh-1',
        fields: { name: 'Main', departmentId: 'branch-a', isActive: true },
    } as const;

    it('stores the decoded payload and hands it to the stream handler', async () => {
        const apply = vi.fn().mockResolvedValue(undefined);
        const result = await deliverSyntheticMessages(
            inbox,
            makeInboxProcessor(dataSource, inbox, apply),
            testRequestContext,
            [message],
        );
        expect(result).toEqual({ processed: 1, failed: 0 });
        const [row] = await dataSource.getRepository(IntegrationInboxEvent).find();
        expect(row).toMatchObject({ stream: 'warehouse', entityId: 'wh-1', status: 'processed' });
        expect(row.payload).toMatchObject({ name: 'Main', departmentId: 'branch-a' });
        expect(apply).toHaveBeenCalledTimes(1);
    });

    it('delivering the same message twice leaves one row and one effect', async () => {
        const apply = vi.fn().mockResolvedValue(undefined);
        const processor = makeInboxProcessor(dataSource, inbox, apply);
        await deliverSyntheticMessages(inbox, processor, testRequestContext, [message]);
        await deliverSyntheticMessages(inbox, processor, testRequestContext, [message]);
        expect(await dataSource.getRepository(IntegrationInboxEvent).count()).toBe(1);
        expect(apply).toHaveBeenCalledTimes(1);
    });
});
