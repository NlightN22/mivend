import { describe, expect, it, vi } from 'vitest';

import { RabbitMQService } from '../../rabbitmq.service';
import { SyncService } from '../../sync.service';
import type { SyncPluginOptions } from '../../types';

const options: SyncPluginOptions = { instanceType: 'central', instanceId: 'central' };
const logger = { info: vi.fn(), error: vi.fn(), dlq: vi.fn() } as never;

describe('sync transport without a broker configured', () => {
    it('does not connect, refuses to publish and ignores subscriptions', async () => {
        const transport = new RabbitMQService(options, logger);
        expect(transport.enabled).toBe(false);
        await expect(transport.publish('a.b', {})).rejects.toThrow('disabled');
        await expect(
            transport.subscribe('q', '#.central', async () => undefined),
        ).resolves.toBeUndefined();
        await transport.onModuleDestroy();
    });

    it('writes nothing to the outbox and drains nothing', async () => {
        const connection = { getRepository: vi.fn(), withTransaction: vi.fn() };
        const service = new SyncService(
            connection as never,
            { enabled: false } as never,
            options,
            logger,
        );
        await service.writeToOutbox(
            {} as never,
            { eventType: 'x', payload: {} } as never,
            'all-branches',
        );
        await service.processOutbox({} as never);
        expect(connection.getRepository).not.toHaveBeenCalled();
        expect(connection.withTransaction).not.toHaveBeenCalled();
    });
});
