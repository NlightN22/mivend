import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { Logger } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { SoftReservationService } from '@mivend/plugin-reservation';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';
import type { ApprovalReasonCode } from 'shared';

import { bodyHash } from './canonical-json';
import { APPROVAL_KINDS } from './approval-kind';
import type { ApprovalKind } from './approval-kind';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { settleOrderApproval } from './order-approval-settle';
import { stateAfter, writeOrderApprovalState } from './order-approval-state';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from './types';
import type { ExternalApprovalsOptions } from './types';

export type EnsureRequestedResult = 'created' | 'unchanged' | 'skipped';

@Injectable()
export class ExternalApprovalRequestService {
    constructor(
        private readonly connection: TransactionalConnection,
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
        private readonly numbering: NumberingService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
        private readonly softReservations: SoftReservationService,
    ) {}

    // Only writes the outbox rows and the order state; the sender worker does the HTTP call.
    // skipTypes: kinds an edit made unnecessary (their open requests are already withdrawn).
    async ensureRequested(
        ctx: RequestContext,
        orderId: number | string,
        skipTypes: ReadonlySet<string> = new Set(),
        explicitPrepayment = false,
    ): Promise<EnsureRequestedResult> {
        const result = await withAggregateLock(
            this.connection,
            ctx,
            `order-approval:${orderId}`,
            async txCtx => {
                const results: EnsureRequestedResult[] = [];
                const holds: ApprovalReasonCode[] = [];
                for (const kind of this.kinds) {
                    if (skipTypes.has(kind.approvalType)) continue;
                    results.push(
                        await this.ensureKind(txCtx, kind, orderId, holds, explicitPrepayment),
                    );
                }
                if (!results.includes('created')) {
                    await settleOrderApproval(
                        this.connection,
                        txCtx,
                        orderId,
                        holds,
                        skipTypes.size > 0,
                    );
                }
                if (results.includes('created')) return 'created';
                return results.includes('unchanged') ? 'unchanged' : 'skipped';
            },
        );
        if (result === 'created') await this.holdFreeStock(ctx, orderId);
        return result;
    }

    // Best effort, after the approval lock: a failed hold never blocks or fails the request.
    private async holdFreeStock(ctx: RequestContext, orderId: number | string): Promise<void> {
        try {
            await this.softReservations.softReserveOrder(ctx, orderId);
        } catch (error) {
            Logger.warn(`Soft reservation of order ${orderId} failed: ${String(error)}`, loggerCtx);
        }
    }

    private async ensureKind(
        txCtx: RequestContext,
        kind: ApprovalKind,
        orderId: number | string,
        holds: ApprovalReasonCode[],
        explicitPrepayment: boolean,
    ): Promise<EnsureRequestedResult> {
        const loaded = await kind.load(txCtx, orderId, explicitPrepayment);
        if (!loaded.required) {
            if (loaded.managerDecision) holds.push(loaded.managerDecision.code);
            return 'skipped';
        }
        const bodyOptions = {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        };
        const hash = bodyHash(kind.buildBody(loaded.facts, 0, bodyOptions));
        const [latest] = await ctxQuery<
            Array<{ version: number; bodyHash: string; cancelled: boolean; status: string }>
        >(
            this.connection,
            txCtx,
            `SELECT version, "bodyHash", status, ("cancelKey" IS NOT NULL) AS cancelled FROM external_approval_request
                  WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [loaded.orderUuid, kind.approvalType],
        );
        // A withdrawn or failed version cannot be resubmitted: the same body goes out as the next version.
        if (latest?.bodyHash === hash && !latest.cancelled && latest.status !== 'failed') {
            return 'unchanged';
        }
        const version = (latest?.version ?? 0) + 1;
        const enriched = kind.enrich
            ? await kind.enrich(txCtx, loaded.facts, bodyOptions)
            : loaded.facts;
        const body = kind.buildBody(enriched, version, bodyOptions);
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
