import { Inject, Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService, Logger, ProcessContext } from '@vendure/core';
import { Kafka } from 'kafkajs';
import type { SASLOptions } from 'kafkajs';

import { ApprovalResultService } from './approval-result.service';
import { resolveConsumerConfig } from './result-consumer-config';
import { ResultConsumerRunner } from './result-consumer-runner';
import type { ConsumerLike } from './result-consumer-runner';
import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from './types';
import type { ExternalApprovalsOptions } from './types';

// Worker process only: a second group member in the main process would trigger a rebalance.
@Injectable()
export class ResultConsumerBootstrapService implements OnApplicationBootstrap, OnModuleDestroy {
    private runner: ResultConsumerRunner | undefined;

    constructor(
        private readonly results: ApprovalResultService,
        private readonly processContext: ProcessContext,
        private readonly configService: ConfigService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central' || !this.processContext.isWorker) return;
        const queues = this.configService.jobQueueOptions?.activeQueues;
        if (Array.isArray(queues) && queues.length > 0 && queues.every(q => q === 'send-email'))
            return;
        this.runner = new ResultConsumerRunner({
            resolveConfig: () => resolveConsumerConfig(this.options.resultConsumer ?? {}),
            createConsumer: config =>
                // kafkajs' Consumer is wider than the surface the runner uses.
                new Kafka({
                    clientId: 'mivend-approvals',
                    brokers: config.brokers,
                    ssl: config.ssl,
                    sasl: config.sasl as SASLOptions | undefined,
                }).consumer({ groupId: config.groupId }) as unknown as ConsumerLike,
            handle: message => this.results.handle(message),
            log: {
                error: text => Logger.error(text, loggerCtx),
                warn: text => Logger.warn(text, loggerCtx),
                info: text => Logger.info(text, loggerCtx),
            },
        });
        this.runner.start();
    }

    async onModuleDestroy(): Promise<void> {
        await this.runner?.stop();
    }
}
