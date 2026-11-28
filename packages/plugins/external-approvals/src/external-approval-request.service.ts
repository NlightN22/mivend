import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { bodyHash } from './canonical-json';
import { CreditFactsService } from './credit-facts.service';
import { buildCreditRequestBody } from './credit-request-body';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { stateAfter, writeOrderApprovalState } from './order-approval-state';
import { CREDIT_APPROVAL_TYPE, DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

export type EnsureRequestedResult = 'created' | 'unchanged' | 'skipped';

@Injectable()
export class ExternalApprovalRequestService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly factsService: CreditFactsService,
        private readonly numbering: NumberingService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    // Only writes the outbox row and the order state; the sender worker does the HTTP call.
    async ensureRequested(
        ctx: RequestContext,
        orderId: number | string,
    ): Promise<EnsureRequestedResult> {
        return withAggregateLock(this.connection, ctx, `order-approval:${orderId}`, async txCtx => {
            const loaded = await this.factsService.load(txCtx, orderId);
            if (!loaded.required) return 'skipped';
            const bodyOptions = {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            };
            const hash = bodyHash(buildCreditRequestBody(loaded.facts, 0, bodyOptions));
            const [latest] = await ctxQuery<Array<{ version: number; bodyHash: string }>>(
                this.connection,
                txCtx,
                `SELECT version, "bodyHash" FROM external_approval_request
                      WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
                [loaded.facts.orderUuid, CREDIT_APPROVAL_TYPE],
            );
            if (latest?.bodyHash === hash) return 'unchanged';
            const version = (latest?.version ?? 0) + 1;
            const body = buildCreditRequestBody(loaded.facts, version, bodyOptions);
            const inserted = await this.insertIgnoringDuplicate(txCtx, {
                orderId: loaded.orderId,
                orderUuid: loaded.facts.orderUuid,
                version,
                bodyHash: hash,
                requestBody: body as unknown as Record<string, unknown>,
            });
            if (!inserted) return 'unchanged';
            const next = stateAfter(loaded.approvalState, 'requested');
            await writeOrderApprovalState(this.connection, txCtx, loaded.orderId, next, null);
            return 'created';
        });
    }

    private async insertIgnoringDuplicate(
        ctx: RequestContext,
        row: Pick<
            ExternalApprovalRequest,
            'orderId' | 'orderUuid' | 'version' | 'bodyHash' | 'requestBody'
        >,
    ): Promise<boolean> {
        const number = await this.numbering.next(ctx, 'external-approval');
        const result = await this.connection
            .getRepository(ctx, ExternalApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                ...row,
                requestBody: row.requestBody as never,
                uuid: randomUUID(),
                number,
                approvalType: CREDIT_APPROVAL_TYPE,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
        return Array.isArray(result.raw) && result.raw.length > 0;
    }
}
