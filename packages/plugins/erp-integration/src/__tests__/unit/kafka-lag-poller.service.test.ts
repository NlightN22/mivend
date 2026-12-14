import { testRequestContextService } from '../test-request-context-service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@vendure/core', async importOriginal => {
    const actual = await importOriginal<typeof import('@vendure/core')>();
    return { ...actual, Logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

import { Logger } from '@vendure/core';
import { KafkaLagPollerService } from '../../kafka-lag-poller.service';
import { makeAdmin, makeDataSource, makeOptions, makeService } from './kafka-lag-poller-fixtures';

describe('KafkaLagPollerService', () => {
    beforeEach(() => {
        vi.mocked(Logger.warn).mockClear();
        vi.mocked(Logger.error).mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('skips a topic the broker does not show, asking nothing about it, and warns once an hour', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const admin = makeAdmin({
            topicOffsetsByTopic: { 'topic-b': [{ partition: 0, offset: '10' }] },
            groupOffsetsByTopic: { 'topic-b': [{ partition: 0, offset: '5' }] },
            hiddenTopics: ['topic-a'],
        });
        const service = makeService(admin);

        const result = await service.pollAll();
        vi.advanceTimersByTime(3_599_000);
        await service.pollAll();

        expect(result).toEqual({ polledTopics: 1, failedTopics: [], skippedTopics: ['topic-a'] });
        expect(admin.fetchTopicOffsets).not.toHaveBeenCalledWith('topic-a');
        expect(admin.fetchOffsets).not.toHaveBeenCalledWith(
            expect.objectContaining({ topics: ['topic-a'] }),
        );
        expect(Logger.warn).toHaveBeenCalledTimes(1);
        expect(Logger.error).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1_000);
        await service.pollAll();

        expect(Logger.warn).toHaveBeenCalledTimes(2);
    });

    it.each([
        { type: 'TOPIC_AUTHORIZATION_FAILED' },
        { originalError: { type: 'UNKNOWN_TOPIC_OR_PARTITION' } },
    ])('treats a listed topic refused with %o as skipped, not failed', async refusal => {
        const admin = makeAdmin({ topicOffsetsByTopic: {}, groupOffsetsByTopic: {} });
        admin.fetchTopicOffsets.mockImplementation(async topic => {
            if (topic === 'topic-a') throw Object.assign(new Error('refused'), refusal);
            return [];
        });

        const result = await makeService(admin).pollAll();

        expect(result).toEqual({ polledTopics: 1, failedTopics: [], skippedTopics: ['topic-a'] });
        expect(Logger.error).not.toHaveBeenCalled();
    });

    it('computes lag as endOffset - committedOffset per partition', async () => {
        const admin = makeAdmin({
            topicOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '100' }] },
            groupOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '60' }] },
        });
        const { dataSource, rows } = makeDataSource();
        const service = new KafkaLagPollerService(
            makeOptions({
                kafkaConsumer: {
                    brokers: ['x'],
                    clientId: 'x',
                    groupId: 'grp',
                    topics: { category: 'topic-a' } as never,
                },
            }),
            dataSource,
            testRequestContextService,
        );
        vi.spyOn(
            service as unknown as { createAdmin: () => unknown },
            'createAdmin',
        ).mockReturnValue(admin as never);

        const result = await service.pollAll();

        expect(result).toEqual({ polledTopics: 1, failedTopics: [], skippedTopics: [] });
        expect(rows).toEqual([
            expect.objectContaining({
                topic: 'topic-a',
                partition: 0,
                committedOffset: '60',
                endOffset: '100',
                lag: '40',
            }),
        ]);
    });

    it('reports lag as "0" (not null/"unknown") when the consumer is fully caught up', async () => {
        const admin = makeAdmin({
            topicOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '172997' }] },
            groupOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '172997' }] },
        });
        const { dataSource, rows } = makeDataSource();
        const service = new KafkaLagPollerService(
            makeOptions({
                kafkaConsumer: {
                    brokers: ['x'],
                    clientId: 'x',
                    groupId: 'grp',
                    topics: { category: 'topic-a' } as never,
                },
            }),
            dataSource,
            testRequestContextService,
        );
        vi.spyOn(
            service as unknown as { createAdmin: () => unknown },
            'createAdmin',
        ).mockReturnValue(admin as never);

        await service.pollAll();

        expect(rows).toEqual([
            expect.objectContaining({ committedOffset: '172997', endOffset: '172997', lag: '0' }),
        ]);
    });

    it('reports lag as null when the consumer group has never committed an offset (offset -1)', async () => {
        const admin = makeAdmin({
            topicOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '100' }] },
            groupOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '-1' }] },
        });
        const { dataSource, rows } = makeDataSource();
        const service = new KafkaLagPollerService(
            makeOptions({
                kafkaConsumer: {
                    brokers: ['x'],
                    clientId: 'x',
                    groupId: 'grp',
                    topics: { category: 'topic-a' } as never,
                },
            }),
            dataSource,
            testRequestContextService,
        );
        vi.spyOn(
            service as unknown as { createAdmin: () => unknown },
            'createAdmin',
        ).mockReturnValue(admin as never);

        await service.pollAll();

        expect(rows).toEqual([
            expect.objectContaining({ committedOffset: null, endOffset: '100', lag: null }),
        ]);
    });

    it('isolates a failing topic — other topics still get polled and persisted', async () => {
        const admin = makeAdmin({
            topicOffsetsByTopic: { 'topic-b': [{ partition: 0, offset: '10' }] },
            groupOffsetsByTopic: { 'topic-b': [{ partition: 0, offset: '5' }] },
            failTopics: ['topic-a'],
        });
        const { dataSource, rows } = makeDataSource();
        const service = new KafkaLagPollerService(
            makeOptions(),
            dataSource,
            testRequestContextService,
        );
        vi.spyOn(
            service as unknown as { createAdmin: () => unknown },
            'createAdmin',
        ).mockReturnValue(admin as never);

        const result = await service.pollAll();

        expect(result).toEqual({
            polledTopics: 1,
            failedTopics: ['topic-a'],
            skippedTopics: [],
        });
        expect(Logger.error).toHaveBeenCalledTimes(1);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(expect.objectContaining({ topic: 'topic-b', lag: '5' }));
    });

    it('logs a warning when lag exceeds the configured threshold', async () => {
        const admin = makeAdmin({
            topicOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '2000' }] },
            groupOffsetsByTopic: { 'topic-a': [{ partition: 0, offset: '0' }] },
        });
        const { dataSource } = makeDataSource();
        const service = new KafkaLagPollerService(
            makeOptions({
                kafkaLagWarnThreshold: 500,
                kafkaConsumer: {
                    brokers: ['x'],
                    clientId: 'x',
                    groupId: 'grp',
                    topics: { category: 'topic-a' } as never,
                },
            }),
            dataSource,
            testRequestContextService,
        );
        vi.spyOn(
            service as unknown as { createAdmin: () => unknown },
            'createAdmin',
        ).mockReturnValue(admin as never);

        await service.pollAll();

        expect(Logger.warn).toHaveBeenCalledWith(expect.stringContaining('lag'), expect.anything());
    });

    it('always disconnects the admin client, even when a topic poll throws', async () => {
        const admin = makeAdmin({
            topicOffsetsByTopic: {},
            groupOffsetsByTopic: {},
            failTopics: ['topic-a', 'topic-b'],
        });
        const { dataSource } = makeDataSource();
        const service = new KafkaLagPollerService(
            makeOptions(),
            dataSource,
            testRequestContextService,
        );
        vi.spyOn(
            service as unknown as { createAdmin: () => unknown },
            'createAdmin',
        ).mockReturnValue(admin as never);

        await service.pollAll();

        expect(admin.disconnect).toHaveBeenCalledTimes(1);
    });
});
