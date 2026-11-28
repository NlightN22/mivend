import type { ResolvedConsumerConfig, ConfigResult } from './result-consumer-config';
import type { ResultMessage } from './approval-result.service';

export interface KafkaMessageLike {
    key: Buffer | null;
    value: Buffer | null;
    offset: string;
}

export interface ConsumerLike {
    connect(): Promise<void>;
    subscribe(input: { topic: string; fromBeginning: boolean }): Promise<void>;
    run(input: {
        eachMessage: (p: { message: KafkaMessageLike; partition: number }) => Promise<void>;
    }): Promise<void>;
    disconnect(): Promise<void>;
    on(event: string, listener: (payload: { payload: { restart: boolean } }) => void): unknown;
    events: { CRASH: string };
}

export interface RunnerDeps {
    resolveConfig: () => Promise<ConfigResult>;
    createConsumer: (config: ResolvedConsumerConfig) => ConsumerLike;
    handle: (message: ResultMessage) => Promise<unknown>;
    log: {
        error: (text: string) => void;
        warn: (text: string) => void;
        info: (text: string) => void;
    };
    sleep?: (ms: number) => Promise<void>;
}

const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 5 * 60_000;

export function backoffDelay(attempt: number): number {
    return Math.min(BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1), MAX_DELAY_MS);
}

// start() never throws and never blocks the caller: a missing or broken setup logs an error and is retried with backoff.
export class ResultConsumerRunner {
    private stopped = false;
    private consumer: ConsumerLike | undefined;
    private loop: Promise<void> | undefined;
    private failedBefore = false;
    private wake: (() => void) | undefined;

    constructor(private readonly deps: RunnerDeps) {}

    start(): void {
        if (!this.loop) this.loop = this.connectLoop();
    }

    async stop(): Promise<void> {
        this.stopped = true;
        this.wake?.();
        await this.loop;
        await this.consumer?.disconnect().catch(() => undefined);
    }

    private sleep(ms: number): Promise<void> {
        if (this.deps.sleep) return this.deps.sleep(ms);
        return new Promise(resolve => {
            const timer = setTimeout(resolve, ms);
            this.wake = () => {
                clearTimeout(timer);
                resolve();
            };
        });
    }

    private async connectLoop(): Promise<void> {
        for (let attempt = 1; !this.stopped; attempt += 1) {
            const error = await this.connectOnce();
            if (error === null) return;
            const delay = backoffDelay(attempt);
            const text = `Approval result consumer is not running: ${error}; retrying in ${delay} ms`;
            if (this.failedBefore) this.deps.log.warn(text);
            else this.deps.log.error(text);
            this.failedBefore = true;
            await this.sleep(delay);
        }
    }

    private async connectOnce(): Promise<string | null> {
        try {
            const resolved = await this.deps.resolveConfig();
            if (!resolved.ok) return resolved.error;
            const consumer = this.deps.createConsumer(resolved.config);
            this.consumer = consumer;
            consumer.on(consumer.events.CRASH, ({ payload }) => {
                if (payload.restart || this.stopped) return;
                this.deps.log.warn('Approval result consumer crashed, rebuilding it');
                this.loop = this.connectLoop();
            });
            await consumer.connect();
            await consumer.subscribe({ topic: resolved.config.topic, fromBeginning: true });
            await consumer.run({
                eachMessage: ({ message, partition }) =>
                    this.deps
                        .handle({
                            value: message.value ? message.value.toString('utf8') : null,
                            key: message.key ? message.key.toString('utf8') : null,
                            partition,
                            offset: message.offset,
                        })
                        .then(() => undefined),
            });
            this.deps.log.info('Approval result consumer started');
            return null;
        } catch (error) {
            await this.consumer?.disconnect().catch(() => undefined);
            return error instanceof Error ? error.message : String(error);
        }
    }
}
