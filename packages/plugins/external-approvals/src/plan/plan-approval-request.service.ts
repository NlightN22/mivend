import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { PlanPartRequestPort } from '@mivend/plugin-sales-planning';
import { TransactionalConnection } from '@vendure/core';
import { randomUUID } from 'crypto';

import { ExternalPlanApprovalRequest } from '../entities/external-plan-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { PlanFactsService } from './plan-facts.service';
import { buildPlanRequestBody } from './plan-request-body';

// Writes the outbox row inside the submit transaction; the sender task does the HTTP call later.
@Injectable()
export class PlanApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: PlanFactsService,
        private readonly port: PlanPartRequestPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register((ctx, partId) => this.enqueue(ctx, partId));
    }

    // One row per part revision: a repeat of the same submit is a no-op, a new revision supersedes the open request.
    async enqueue(ctx: RequestContext, partId: number): Promise<void> {
        const loaded = await this.facts.load(ctx, partId);
        if (loaded.kind === 'skipped') {
            if (loaded.reason === 'no-submitter') {
                throw new UserInputError('Your account has no ERP user id to submit with');
            }
            return;
        }
        const { facts } = loaded;
        const body = buildPlanRequestBody(facts, {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        });
        await this.connection
            .getRepository(ctx, ExternalPlanApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                versionId: facts.versionId,
                documentUuid: facts.partUuid,
                documentVersion: facts.partRevision,
                partId: facts.partId,
                partRevision: facts.partRevision,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
