import { describe, expect, it, vi } from 'vitest';

import { resolveConsumerConfig } from '../../result-consumer-config';
import { ResultConsumerRunner, backoffDelay } from '../../result-consumer-runner';
import type { ConsumerLike, KafkaMessageLike } from '../../result-consumer-runner';
import type { ConfigResult } from '../../result-consumer-config';

const okConfig: ConfigResult = {
    ok: true,
    config: { brokers: ['b:1'], topic: 't', groupId: 'g', ssl: false },
};

class FakeConsumer implements ConsumerLike {
    events = { CRASH: 'crash' };
    deliver: ((m: KafkaMessageLike) => Promise<void>) | undefined;
    connect = vi.fn(async () => undefined);
    subscribe = vi.fn(async () => undefined);
    disconnect = vi.fn(async () => undefined);
    on = vi.fn();
    async run(input: Parameters<ConsumerLike['run']>[0]): Promise<void> {
        this.deliver = message => input.eachMessage({ message, partition: 0 });
    }
}

function deps(over: Partial<ConstructorParameters<typeof ResultConsumerRunner>[0]> = {}) {
    const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
    return { log, resolveConfig: async () => okConfig, sleep: async () => undefined, ...over };
}

describe('ResultConsumerRunner', () => {
    it('logs an error and retries with backoff while not configured, without throwing', async () => {
        let calls = 0;
        const sleeps: number[] = [];
        const consumer = new FakeConsumer();
        const d = deps({
            resolveConfig: async () =>
                ++calls < 3
                    ? { ok: false, error: 'EXTERNAL_APPROVALS_KAFKA_TOPIC is not set' }
                    : okConfig,
            sleep: async ms => void sleeps.push(ms),
            createConsumer: () => consumer,
            handle: async () => undefined,
        });
        const runner = new ResultConsumerRunner(d as never);
        runner.start();
        await vi.waitFor(() => expect(consumer.subscribe).toHaveBeenCalled());
        expect(d.log.error).toHaveBeenCalledTimes(1);
        expect(d.log.warn).toHaveBeenCalledTimes(1);
        expect(sleeps).toEqual([backoffDelay(1), backoffDelay(2)]);
        expect(sleeps[1]).toBeGreaterThan(sleeps[0]);
        await runner.stop();
    });

    it('retries when the broker connection fails', async () => {
        const failing = new FakeConsumer();
        failing.connect.mockRejectedValueOnce(new Error('ECONNREFUSED'));
        const d = deps({ createConsumer: () => failing, handle: async () => undefined });
        const runner = new ResultConsumerRunner(d as never);
        runner.start();
        await vi.waitFor(() => expect(failing.subscribe).toHaveBeenCalled());
        expect(d.log.error).toHaveBeenCalledTimes(1);
        await runner.stop();
    });

    it('resolves a message only after the handler finished and propagates its failure', async () => {
        const consumer = new FakeConsumer();
        const order: string[] = [];
        let fail = false;
        const d = deps({
            createConsumer: () => consumer,
            handle: async () => {
                await Promise.resolve();
                order.push('handled');
                if (fail) throw new Error('db down');
            },
        });
        const runner = new ResultConsumerRunner(d as never);
        runner.start();
        await vi.waitFor(() => expect(consumer.deliver).toBeDefined());
        const msg = { key: Buffer.from('k'), value: Buffer.from('{}'), offset: '5' };
        await consumer.deliver!(msg).then(() => order.push('resolved'));
        expect(order).toEqual(['handled', 'resolved']);
        fail = true;
        await expect(consumer.deliver!(msg)).rejects.toThrow('db down');
        await runner.stop();
    });
});

describe('resolveConsumerConfig', () => {
    it('reports missing brokers and topic', async () => {
        expect((await resolveConsumerConfig({})).ok).toBe(false);
        expect((await resolveConsumerConfig({ brokers: ['b:1'] })).ok).toBe(false);
    });

    it('builds a plain config with the default group', async () => {
        const result = await resolveConsumerConfig({ brokers: ['b:1'], topic: 't' });
        expect(result).toEqual({
            ok: true,
            config: { brokers: ['b:1'], topic: 't', groupId: 'mivend-hub-approvals', ssl: false },
        });
    });

    it('fails for an unreadable secret file or an unsupported mechanism', async () => {
        const base = { brokers: ['b:1'], topic: 't', saslUsername: 'u' };
        expect(
            (
                await resolveConsumerConfig({
                    ...base,
                    saslMechanism: 'scram-sha-512',
                    saslPasswordFile: '/nonexistent/x',
                })
            ).ok,
        ).toBe(false);
        expect(
            (await resolveConsumerConfig({ ...base, saslMechanism: 'gssapi', saslPassword: 'p' }))
                .ok,
        ).toBe(false);
        const ok = await resolveConsumerConfig({
            ...base,
            ssl: true,
            saslMechanism: 'SCRAM-SHA-512',
            saslPassword: 'p',
        });
        expect(ok).toMatchObject({
            ok: true,
            config: { ssl: true, sasl: { mechanism: 'scram-sha-512' } },
        });
    });
});
