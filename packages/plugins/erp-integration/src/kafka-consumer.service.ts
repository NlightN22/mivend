import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Logger, RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { Consumer, Kafka } from 'kafkajs';
import type { EachMessagePayload, SASLOptions } from 'kafkajs';

import { KafkaConsumerStatusMirror } from './kafka-consumer-status-mirror';
import { IntegrationInboxService } from './integration-inbox.service';
import { storeClassified } from './kafka-consumer-store';
import { ENVELOPE_INNER_SCHEMA, JSON_STREAMS, SCHEMA_BY_STREAM } from './kafka-consumer-schemas';
import { classifyEnvelopeMessage, classifyInboundMessage } from './kafka-inbound-message';
import { classifyRebateSettlementMessage } from './rebate-settlement-message';
import { classifyOrderEventMessage, ORDER_EVENT_STREAMS } from './order-events-message';
import { ERP_INTEGRATION_PLUGIN_OPTIONS, loggerCtx } from './types';
import type { ErpIntegrationPluginOptions, InboundStream } from './types';

const ORDER_EVENT_STREAM_SET: ReadonlySet<InboundStream> = new Set(ORDER_EVENT_STREAMS);

// Plain protobuf payloads (no Confluent header) decode statically; offsets commit only after the inbox write.
// Setup documents carry lists of up to 100k ids; the broker's message limit is 8 MiB.
const FETCH_MAX_BYTES = 16 * 1024 * 1024;
const CONNECT_MAX_ATTEMPTS = 8;
const CONNECT_BASE_DELAY_MS = 1000;
const CONNECT_MAX_DELAY_MS = 60_000;
// kafkajs restarts only retriable crashes; a non-retriable one (ACL denial) is retried here with capped backoff.
const CRASH_RETRY_BASE_DELAY_MS = 1000;
const CRASH_RETRY_MAX_DELAY_MS = 60_000;
// A runner can stop without a CRASH event; if not reconnected within this window, rebuild the consumer.
const STALL_WATCHDOG_MS = 120_000;
// Backstop when kafkajs owns the restart: it can back off for minutes, but must not stall forever.
const KAFKAJS_RESTART_BACKSTOP_MS = 600_000;

@Injectable()
export class KafkaConsumerService implements OnModuleDestroy {
    private consumer: Consumer | undefined;
    private connected = false;
    private destroyed = false;
    private crashRetryTimeout: NodeJS.Timeout | undefined;
    private crashRetryAttempt = 0;
    private rebuilding = false;
    private kafkajsRestarting = false;
    private stallWatchdog: NodeJS.Timeout | undefined;
    private readonly statusMirror: KafkaConsumerStatusMirror;

    constructor(
        @Inject(ERP_INTEGRATION_PLUGIN_OPTIONS)
        private readonly options: ErpIntegrationPluginOptions,
        private readonly inbox: IntegrationInboxService,
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
    ) {
        this.statusMirror = new KafkaConsumerStatusMirror(connection, () => this.adminCtx());
    }

    private adminCtx(): Promise<RequestContext> {
        return this.requestContextService.create({ apiType: 'admin' });
    }

    isConnected(): boolean {
        return this.connected;
    }

    // A failed start() must still schedule crash-retry before rethrowing, or the consumer stays dead.
    async start(): Promise<void> {
        this.statusMirror.resetFiles();
        this.statusMirror.markExpected();
        try {
            await this.runOnce();
        } catch (err) {
            this.scheduleCrashRetry();
            throw err;
        }
    }

    // Crashed Consumer instances are never reused; each retry builds a fresh Kafka and Consumer.
    private async runOnce(): Promise<void> {
        this.rebuilding = true;
        try {
            await this.buildAndRun();
        } finally {
            this.rebuilding = false;
        }
    }

    private async buildAndRun(): Promise<void> {
        const kafka = new Kafka({
            clientId: this.options.kafkaConsumer.clientId,
            brokers: this.options.kafkaConsumer.brokers,
            ssl: this.options.kafkaConsumer.ssl,
            sasl: this.options.kafkaConsumer.sasl as SASLOptions | undefined,
        });
        this.consumer = kafka.consumer({
            groupId: this.options.kafkaConsumer.groupId,
            maxBytesPerPartition: FETCH_MAX_BYTES,
            maxBytes: FETCH_MAX_BYTES,
        });

        const consumer = this.consumer;
        consumer.on(consumer.events.CONNECT, () => {
            this.connected = true;
            this.kafkajsRestarting = false;
            this.crashRetryAttempt = 0;
            this.clearStallWatchdog();
            this.statusMirror.set(true);
        });
        const onStopped = (): void => {
            this.connected = false;
            this.statusMirror.set(false);
            if (this.consumer === consumer && !this.kafkajsRestarting) this.armStallWatchdog();
        };
        consumer.on(consumer.events.DISCONNECT, onStopped);
        consumer.on(consumer.events.STOP, onStopped);
        // Only step in when restart is false: kafkajs already restarts; a second reconnect double-joins.
        consumer.on(consumer.events.CRASH, ({ payload }) => {
            if (payload.restart && this.consumer === consumer) {
                this.kafkajsRestarting = true;
                this.clearStallWatchdog();
            }
            onStopped();
            if (payload.restart && this.consumer === consumer) this.armStallWatchdog();
            if (payload.restart || this.consumer !== consumer) return;
            this.scheduleCrashRetry();
        });

        await this.connectWithBackoff();

        // A failed subscribe is logged and skipped: throwing would stop every healthy topic, run() never being reached.
        const streamByTopic = new Map<string, InboundStream>();
        const orderEventTopics = new Set<string>();
        for (const [stream, topic] of Object.entries(this.options.kafkaConsumer.topics)) {
            const isOrderEvent = ORDER_EVENT_STREAM_SET.has(stream as InboundStream);
            if (isOrderEvent && orderEventTopics.has(topic)) continue;
            if (
                !isOrderEvent &&
                !JSON_STREAMS.includes(stream as InboundStream) &&
                !(stream in SCHEMA_BY_STREAM)
            ) {
                Logger.error(
                    `No schema for stream=${stream}, not subscribing to topic=${topic}`,
                    loggerCtx,
                );
                continue;
            }
            try {
                await this.consumer.subscribe({ topic, fromBeginning: true });
                if (isOrderEvent) orderEventTopics.add(topic);
                else streamByTopic.set(topic, stream as InboundStream);
            } catch (err) {
                Logger.error(
                    `Failed to subscribe to topic=${topic} (stream=${stream}): ${
                        err instanceof Error ? err.message : String(err)
                    } — other topics still consumed`,
                    loggerCtx,
                );
            }
        }
        if (streamByTopic.size === 0 && orderEventTopics.size === 0) {
            Logger.error(
                'No topics could be subscribed to — this consumer will receive no messages until at least one succeeds',
                loggerCtx,
            );
        }

        await this.consumer.run({
            eachMessage: async (payload: EachMessagePayload) => {
                if (orderEventTopics.has(payload.topic)) {
                    await this.handleOrderEvent(payload);
                    return;
                }
                const stream = streamByTopic.get(payload.topic);
                if (!stream) return;
                await this.handleMessage(stream, payload);
            },
        });
    }

    private armStallWatchdog(): void {
        const window = this.kafkajsRestarting ? KAFKAJS_RESTART_BACKSTOP_MS : STALL_WATCHDOG_MS;
        if (this.destroyed || this.stallWatchdog || this.crashRetryTimeout || this.rebuilding)
            return;
        this.stallWatchdog = setTimeout(() => {
            this.stallWatchdog = undefined;
            if (this.destroyed || this.connected || this.rebuilding) return;
            Logger.warn('Kafka consumer stalled without reconnecting, rebuilding it', loggerCtx);
            this.scheduleCrashRetry();
        }, window);
    }

    private clearStallWatchdog(): void {
        if (this.stallWatchdog) clearTimeout(this.stallWatchdog);
        this.stallWatchdog = undefined;
    }

    private scheduleCrashRetry(): void {
        if (this.destroyed) return;
        this.clearStallWatchdog();
        if (this.crashRetryTimeout) clearTimeout(this.crashRetryTimeout);
        this.crashRetryAttempt += 1;
        const delay = Math.min(
            CRASH_RETRY_BASE_DELAY_MS * 2 ** (this.crashRetryAttempt - 1),
            CRASH_RETRY_MAX_DELAY_MS,
        );
        Logger.warn(
            `Kafka consumer crashed without kafkajs auto-restart (non-retriable), reconnecting in ${delay}ms (attempt ${this.crashRetryAttempt})`,
            loggerCtx,
        );
        const fire = (): void => {
            this.crashRetryTimeout = undefined;
            if (this.destroyed) return;
            if (this.rebuilding) {
                this.crashRetryTimeout = setTimeout(fire, CRASH_RETRY_BASE_DELAY_MS);
                return;
            }
            this.runOnce().catch(err => {
                Logger.error(
                    `Kafka consumer crash-retry failed to reconnect: ${
                        err instanceof Error ? err.message : String(err)
                    }`,
                    loggerCtx,
                );
                // A failing retry must schedule the next attempt; a one-shot retry would leave the consumer dead.
                this.scheduleCrashRetry();
            });
        };
        this.crashRetryTimeout = setTimeout(fire, delay);
        // best-effort: a half-started consumer may be live and would join the group next to its replacement.
        this.consumer?.disconnect().catch(() => undefined);
    }

    // Unprocessable messages are dead-lettered then committed; a failed recording rethrows (docs/integration-health.md).
    private async handleMessage(
        stream: InboundStream,
        { message, partition }: EachMessagePayload,
    ): Promise<void> {
        const classified = JSON_STREAMS.includes(stream)
            ? classifyRebateSettlementMessage(message, partition ?? 0)
            : this.classifyProtobuf(stream, message, partition ?? 0);
        if (classified.kind === 'skipped') {
            Logger.warn(
                `Skipped ${stream} message type=${classified.type} (offset=${message.offset})`,
                loggerCtx,
            );
            return;
        }
        await storeClassified(
            this.inbox,
            await this.adminCtx(),
            classified,
            stream,
            message.offset,
        );
    }

    private classifyProtobuf(
        stream: InboundStream,
        message: EachMessagePayload['message'],
        partition: number,
    ): ReturnType<typeof classifyEnvelopeMessage> {
        const schema = SCHEMA_BY_STREAM[stream as keyof typeof SCHEMA_BY_STREAM];
        if (!schema) throw new Error(`No schema registered for stream ${stream}`);
        const inner = ENVELOPE_INNER_SCHEMA[stream as keyof typeof SCHEMA_BY_STREAM];
        return inner
            ? classifyEnvelopeMessage(stream, schema, inner, message, partition)
            : classifyInboundMessage(stream, schema, message, partition);
    }

    private async handleOrderEvent({ message, partition }: EachMessagePayload): Promise<void> {
        const classified = classifyOrderEventMessage(message, partition ?? 0);
        if (classified.kind === 'skipped') {
            Logger.warn(
                `Skipped order event type=${classified.type} (offset=${message.offset})`,
                loggerCtx,
            );
            return;
        }
        const stream =
            classified.kind === 'enqueue' ? classified.input.stream : classified.rejected.stream;
        await storeClassified(
            this.inbox,
            await this.adminCtx(),
            classified,
            stream,
            message.offset,
        );
    }

    private async connectWithBackoff(): Promise<void> {
        let attempt = 0;
        for (;;) {
            try {
                await this.consumer!.connect();
                return;
            } catch (err) {
                attempt += 1;
                if (attempt >= CONNECT_MAX_ATTEMPTS) throw err;
                const delay = Math.min(
                    CONNECT_BASE_DELAY_MS * 2 ** (attempt - 1),
                    CONNECT_MAX_DELAY_MS,
                );
                Logger.warn(
                    `Kafka consumer connect attempt ${attempt} failed, retrying in ${delay}ms`,
                    loggerCtx,
                );
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
    }

    async onModuleDestroy(): Promise<void> {
        this.destroyed = true;
        if (this.crashRetryTimeout) clearTimeout(this.crashRetryTimeout);
        this.clearStallWatchdog();
        this.connected = false;
        try {
            await this.consumer?.disconnect();
        } catch (err) {
            Logger.error(
                `Kafka consumer disconnect failed on shutdown: ${
                    err instanceof Error ? err.message : String(err)
                }`,
                loggerCtx,
            );
        }
        await this.statusMirror.setFinal(false);
    }
}
