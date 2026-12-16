import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventBus, RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { ApprovalCancelService } from '../approval-cancel.service';
import { APPROVAL_KINDS } from '../approval-kind';
import type { ApprovalKind } from '../approval-kind';
import { collectHolds } from '../approval-holds';
import { LATEST_REQUESTS_SQL } from '../latest-requests.sql';
import { OrderApprovalResolvedEvent } from '../order-approval-resolved.event';
import { computeOrderApproval } from '../order-approval-aggregate';
import type { KindRequestSnapshot } from '../order-approval-aggregate';
import { SqlOrderFlowStore } from '../order-flow.store';
import { CREDIT_APPROVAL_TYPE, loggerCtx } from '../types';
import { APPROVAL_CAUSE_ADAPTERS } from './approval-cause-adapter';
import type { ApprovalCauseAdapter, OpenApprovalRequest } from './approval-cause-adapter';

export const CAUSE_SWEEP_LIMIT = 100;
const OPEN_KINDS_LIMIT = 50;
const OPEN_ORDERS_CEILING = 5000;

export interface RemainingCause {
    approvalType: string;
    causes: string[];
}

export interface CauseReevaluation {
    closed: string[];
    remaining: RemainingCause[];
}

const OPEN_REQUESTS_SQL = `SELECT r."approvalType", r."orderUuid", r."requestBody" AS body
    FROM external_approval_request r
   WHERE r."orderId" = $1 AND r.status IN ('queued', 'sent', 'accepted') AND r."cancelKey" IS NULL
     AND r.version = (SELECT max(m.version) FROM external_approval_request m
                       WHERE m."orderId" = r."orderId" AND m."approvalType" = r."approvalType")`;

const OPEN_ORDERS_OF_COUNTERPARTY_SQL = `SELECT page.id FROM (SELECT o.id FROM external_approval_request r
    JOIN "order" o ON o.id = r."orderId"
   WHERE r."approvalType" = $1 AND r.status IN ('queued', 'sent', 'accepted') AND r."cancelKey" IS NULL
     AND o.state <> 'Cancelled' AND o."customFieldsErporderid" IS NULL
     AND ($2::text IS NULL OR r."requestBody" -> 'counterparty' ->> 'id' = $2) AND o.id > $3
   GROUP BY o.id ORDER BY o.id ASC LIMIT $4) page ORDER BY page.id ASC`;

// One entry point for every kind: an open request whose cause is gone is closed at the service and the order continues like an approved one.
@Injectable()
export class ApprovalCauseReevaluationService {
    private readonly adapters: Map<string, ApprovalCauseAdapter>;
    // Overridable in tests; the sweep walks open orders by id in batches of this size.
    sweepBatch = CAUSE_SWEEP_LIMIT;
    private sweepCursor = 0;

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly store: SqlOrderFlowStore,
        private readonly cancel: ApprovalCancelService,
        private readonly eventBus: EventBus,
        private readonly requestContextService: RequestContextService,
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
        @Inject(APPROVAL_CAUSE_ADAPTERS) adapters: ApprovalCauseAdapter[],
    ) {
        this.adapters = new Map(adapters.map(a => [a.approvalType, a]));
    }

    async reevaluateOrder(ctx: RequestContext, orderId: number): Promise<CauseReevaluation> {
        const result = await this.store.inLock(ctx, orderId, tx =>
            this.decideUnderLock(tx, orderId),
        );
        if (result.resolved) await this.eventBus.publish(result.resolved);
        return result.outcome;
    }

    async reevaluateCounterparty(
        ctx: RequestContext,
        erpId: string | null,
        after = 0,
        limit = CAUSE_SWEEP_LIMIT,
    ): Promise<{ closed: number; scanned: number; lastId: number }> {
        const open = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            OPEN_ORDERS_OF_COUNTERPARTY_SQL,
            [CREDIT_APPROVAL_TYPE, erpId, after, limit + 1],
            OPEN_ORDERS_CEILING,
        );
        const rows = open.slice(0, limit);
        let closed = 0;
        for (const { id } of rows) {
            try {
                closed += (await this.reevaluateOrder(ctx, id)).closed.length;
            } catch (error) {
                Logger.error(
                    `Cause re-evaluation of order ${id} failed: ${String(error)}`,
                    loggerCtx,
                );
            }
        }
        return {
            closed,
            scanned: rows.length,
            lastId: rows.length > 0 ? rows[rows.length - 1].id : 0,
        };
    }

    // Walks every open order over successive runs: the cursor moves past the last id of a full batch and wraps at the end.
    async sweep(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const result = await this.reevaluateCounterparty(
            ctx,
            null,
            this.sweepCursor,
            this.sweepBatch,
        );
        this.sweepCursor = result.scanned < this.sweepBatch ? 0 : result.lastId;
        return result.closed;
    }

    // Read-only: the causes that still hold the open approvals of an order (what the staff action shows).
    async remainingCauses(ctx: RequestContext, orderId: number): Promise<RemainingCause[]> {
        const remaining: RemainingCause[] = [];
        for (const request of await this.openRequests(ctx, orderId)) {
            const verdict = await this.adapters
                .get(request.approvalType)
                ?.evaluate(ctx, orderId, request);
            if (verdict?.remains) {
                remaining.push({ approvalType: request.approvalType, causes: verdict.causes });
            }
        }
        return remaining;
    }

    private openRequests(ctx: RequestContext, orderId: number): Promise<OpenApprovalRequest[]> {
        return ctxQueryBounded<OpenApprovalRequest>(
            this.connection,
            ctx,
            OPEN_REQUESTS_SQL,
            [orderId],
            OPEN_KINDS_LIMIT,
        );
    }

    private async decideUnderLock(
        tx: RequestContext,
        orderId: number,
    ): Promise<{ outcome: CauseReevaluation; resolved: OrderApprovalResolvedEvent | null }> {
        const outcome: CauseReevaluation = { closed: [], remaining: [] };
        const row = await this.store.read(tx, orderId);
        if (!row || row.state === 'Cancelled') return { outcome, resolved: null };
        const open = await this.openRequests(tx, orderId);
        let orderUuid = '';
        for (const request of open) {
            const adapter = this.adapters.get(request.approvalType);
            if (!adapter) continue;
            const verdict = await adapter.evaluate(tx, orderId, request);
            if (verdict.remains) {
                outcome.remaining.push({
                    approvalType: request.approvalType,
                    causes: verdict.causes,
                });
                continue;
            }
            await this.cancel.cancelOpen(tx, orderId, adapter.cancelReason, request.approvalType);
            outcome.closed.push(request.approvalType);
            orderUuid = request.orderUuid;
        }
        if (outcome.closed.length === 0) return { outcome, resolved: null };
        const approved = await this.settle(tx, orderId);
        const resolved = approved
            ? new OrderApprovalResolvedEvent(tx, orderId, orderUuid, 'approved', outcome.closed[0])
            : null;
        return { outcome, resolved };
    }

    // The aggregate of what is left; an order with nothing left to wait for is released as an approved one.
    private async settle(tx: RequestContext, orderId: number): Promise<boolean> {
        const kinds = this.kinds.filter(k => !this.adapters.has(k.approvalType));
        const holds = await collectHolds(kinds, tx, orderId);
        const latest = await ctxQuery<KindRequestSnapshot[]>(
            this.connection,
            tx,
            LATEST_REQUESTS_SQL,
            [orderId],
        );
        const next = computeOrderApproval(latest, { holds });
        const state = next.state === 'NOT_REQUIRED' ? 'APPROVED' : next.state;
        await this.store.write(tx, orderId, state, next.reason, next.detail);
        return state === 'APPROVED';
    }
}
