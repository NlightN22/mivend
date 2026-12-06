import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SliceSetApprovalRequestPort } from '@mivend/plugin-sales-planning';
import { randomUUID } from 'crypto';

import { ExternalSliceSetRequest } from '../entities/external-slice-set-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildSliceSetBody } from './slice-set-body';
import { SliceSetFactsService } from './slice-set-facts.service';

// Writes the outbox row inside the request transaction; the sender task does the HTTP call later.
@Injectable()
export class SliceSetRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: SliceSetFactsService,
        private readonly port: SliceSetApprovalRequestPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register((ctx, approvalRequestId) => this.enqueue(ctx, approvalRequestId));
    }

    async enqueue(ctx: RequestContext, approvalRequestId: number): Promise<void> {
        const facts = await this.facts.load(ctx, approvalRequestId);
        if (!facts) throw new UserInputError('Your account has no ERP user id to submit with');
        const body = buildSliceSetBody(facts, {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        });
        await this.connection.getRepository(ctx, ExternalSliceSetRequest).save(
            new ExternalSliceSetRequest({
                approvalRequestId,
                documentUuid: facts.setUuid,
                documentVersion: facts.revision,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            }),
        );
    }
}
