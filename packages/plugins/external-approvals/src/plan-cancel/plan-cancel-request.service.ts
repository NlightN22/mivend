import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { PlanCancellationRequestPort } from '@mivend/plugin-sales-planning';
import { randomUUID } from 'crypto';

import { ExternalPlanCancelRequest } from '../entities/external-plan-cancel-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildPlanCancelBody } from './plan-cancel-body';
import { PlanCancelFactsService } from './plan-cancel-facts.service';

// Writes the outbox row inside the cancellation transaction; the sender task does the HTTP call later.
@Injectable()
export class PlanCancelRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: PlanCancelFactsService,
        private readonly port: PlanCancellationRequestPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register((ctx, cancellationId) => this.enqueue(ctx, cancellationId));
    }

    async enqueue(ctx: RequestContext, cancellationId: number): Promise<void> {
        const facts = await this.facts.load(ctx, cancellationId);
        if (!facts) throw new UserInputError('Your account has no ERP user id to submit with');
        const body = buildPlanCancelBody(facts, {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        });
        await this.connection.getRepository(ctx, ExternalPlanCancelRequest).save(
            new ExternalPlanCancelRequest({
                cancellationId,
                documentUuid: facts.versionUuid,
                documentVersion: facts.revision,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            }),
        );
    }
}
