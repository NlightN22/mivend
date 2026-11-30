import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { bodyHash } from './canonical-json';
import { APPROVAL_KINDS } from './approval-kind';
import type { ApprovalKind } from './approval-kind';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { stateAfter, writeOrderApprovalState } from './order-approval-state';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

export type EnsureRequestedResult = 'created' | 'unchanged' | 'skipped';

@Injectable()
export class ExternalApprovalRequestService {
    constructor(
        private readonly connection: TransactionalConnection,
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
        private readonly numbering: NumberingService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    // Only writes the outbox rows and the order state; the sender worker does the HTTP call.
    async ensureRequested(
        ctx: RequestContext,
        orderId: number | string,
    ): Promise<EnsureRequestedResult> {
        return withAggregateLock(this.connection, ctx, `order-approval:${orderId}`, async txCtx => {
            const results: EnsureRequestedResult[] = [];
            for (const kind of this.kinds)
                results.push(await this.ensureKind(txCtx, kind, orderId));
            if (results.includes('created')) return 'created';
            return results.includes('unchanged') ? 'unchanged' : 'skipped';
        });
    }

    private async ensureKind(
        txCtx: RequestContext,
        kind: ApprovalKind,
        orderId: number | string,
    ): Promise<EnsureRequestedResult> {
        const loaded = await kind.load(txCtx, orderId);
        if (!loaded.required) {
            const hold = loaded.managerDecision;
            if (hold?.approvalState === 'NOT_REQUIRED') {
                await writeOrderApprovalState(
                    this.connection,
                    txCtx,
                    hold.orderId,
                    'NEEDS_MANAGER_DECISION',
                    hold.code,
                );
            }
            return 'skipped';
        }
        const bodyOptions = {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        };
        const hash = bodyHash(kind.buildBody(loaded.facts, 0, bodyOptions));
        const [latest] = await ctxQuery<
            Array<{ version: number; bodyHash: string; cancelled: boolean }>
        >(
            this.connection,
            txCtx,
            `SELECT version, "bodyHash", ("cancelKey" IS NOT NULL AND outcome = 'cancelled') AS cancelled FROM external_approval_request
                  WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [loaded.orderUuid, kind.approvalType],
        );
        // A cancelled version cannot be resubmitted: the same body goes out as the next version.
        if (latest?.bodyHash === hash && !latest.cancelled) return 'unchanged';
        const version = (latest?.version ?? 0) + 1;
        const body = kind.buildBody(loaded.facts, version, bodyOptions);
        const inserted = await this.insertIgnoringDuplicate(txCtx, {
            orderId: loaded.orderId,
            orderUuid: loaded.orderUuid,
            approvalType: kind.approvalType,
            version,
            bodyHash: hash,
            requestBody: body as Record<string, unknown>,
        });
        if (!inserted) return 'unchanged';
        const next = stateAfter(loaded.approvalState, 'requested');
        await writeOrderApprovalState(this.connection, txCtx, loaded.orderId, next, null);
        return 'created';
    }

    private async insertIgnoringDuplicate(
        ctx: RequestContext,
        row: Pick<
            ExternalApprovalRequest,
            'orderId' | 'orderUuid' | 'approvalType' | 'version' | 'bodyHash' | 'requestBody'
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
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
        return Array.isArray(result.raw) && result.raw.length > 0;
    }
}
