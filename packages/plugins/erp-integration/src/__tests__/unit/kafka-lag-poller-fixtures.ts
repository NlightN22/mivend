import { testRequestContextService } from '../test-request-context-service';
import { Mock, vi } from 'vitest';

import { KafkaLagPollerService } from '../../kafka-lag-poller.service';
import type { ErpIntegrationPluginOptions } from '../../types';

export function makeOptions(
    overrides: Partial<ErpIntegrationPluginOptions> = {},
): ErpIntegrationPluginOptions {
    return {
        instanceType: 'central',
        kafkaEnabled: true,
        kafka: { brokers: ['x'], clientId: 'x' },
        kafkaConsumer: {
            brokers: ['x'],
            clientId: 'x',
            groupId: 'grp',
            topics: { category: 'topic-a', product: 'topic-b' } as never,
        },
        schemaRegistry: { url: 'http://x' },
        ...overrides,
    };
}
export interface MakeAdminResult {
    connect: Mock;
    disconnect: Mock;
    listTopics: Mock<() => Promise<string[]>>;
    fetchTopicOffsets: Mock<(topic: string) => Promise<{ partition: number; offset: string }[]>>;
    fetchOffsets: Mock<
        ({
            topics,
        }: {
            topics: string[];
        }) => Promise<{ topic: string; partitions: { partition: number; offset: string }[] }[]>
    >;
}

export function makeAdmin(behavior: {
    topicOffsetsByTopic: Record<string, Array<{ partition: number; offset: string }>>;
    groupOffsetsByTopic: Record<string, Array<{ partition: number; offset: string }>>;
    failTopics?: string[];
    hiddenTopics?: string[];
}): MakeAdminResult {
    return {
        connect: vi.fn().mockResolvedValue(undefined),
        disconnect: vi.fn().mockResolvedValue(undefined),
        listTopics: vi.fn(async () =>
            ['topic-a', 'topic-b'].filter(topic => !behavior.hiddenTopics?.includes(topic)),
        ),
        fetchTopicOffsets: vi.fn(async (topic: string) => {
            if (behavior.failTopics?.includes(topic)) throw new Error(`denied: ${topic}`);
            return behavior.topicOffsetsByTopic[topic] ?? [];
        }),
        fetchOffsets: vi.fn(async ({ topics }: { topics: string[] }) => {
            const topic = topics[0];
            return [{ topic, partitions: behavior.groupOffsetsByTopic[topic] ?? [] }];
        }),
    };
}

export function makeDataSource(): { rows: Record<string, unknown>[]; dataSource: never } {
    const rows: Array<Record<string, unknown>> = [];
    const upsert = vi.fn(async (data: Record<string, unknown>) => {
        rows.push(data);
    });
    return {
        rows,
        dataSource: {
            getRepository: (_entity: unknown) => ({ upsert, delete: vi.fn(async () => undefined) }),
        } as never,
    };
}

export function makeService(admin: MakeAdminResult): KafkaLagPollerService {
    const service = new KafkaLagPollerService(
        makeOptions(),
        makeDataSource().dataSource,
        testRequestContextService,
    );
    vi.spyOn(service as unknown as { createAdmin: () => unknown }, 'createAdmin').mockReturnValue(
        admin as never,
    );
    return service;
}
