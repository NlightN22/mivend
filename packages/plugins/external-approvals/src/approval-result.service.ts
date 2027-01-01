import { Injectable } from '@nestjs/common';
import { EventBus, Logger, RequestContextService } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { parseApprovalMessage } from './approval-event';
import type { ApprovalEvent } from './approval-event';
import type { ApprovalState } from './approval-state';
import { computeOrderApproval } from './order-approval-aggregate';
import { OrderApprovalResolvedEvent } from './order-approval-resolved.event';
import { decideResult, lastDecisionComment } from './result-decision';
import { PlanCancelResultHandler } from './plan-cancel/plan-cancel-result.handler';
import { SliceSetResultHandler } from './slice-set/slice-set-result.handler';
import { PlanResultHandler } from './plan/plan-result.handler';
import { ContractTermCloseHandler } from './contract-term/contract-term-close.handler';
import { CommitmentDecisionCloseHandler } from './commitment-decision/commitment-decision-close.handler';
import { PartnerEmptyCloseHandler } from './partner-empty/partner-empty-close.handler';
import { PartnerFollowupCloseHandler } from './partner-followup/partner-followup-close.handler';
import { SignedCopyNoticeCloseHandler } from './signed-copy-notice/signed-copy-notice-close.handler';
import { PlanReviewCloseHandler } from './plan-review/plan-review-close.handler';
import { TerritoryTaskCloseHandler } from './territory-task/territory-task-close.handler';
import { GrantResultHandler } from './grant/grant-result.handler';
import { ContractLimitResultHandler } from './contract-limit/contract-limit-result.handler';
import { PartnerCreditResultHandler } from './partner-credit/partner-credit-result.handler';
import { RebateAgreementResultHandler } from './rebate-agreement/rebate-agreement-result.handler';
import { EquipmentSettlementResultHandler } from './equipment-settlement/equipment-settlement-result.handler';
import { NonFulfilmentResultHandler } from './commitment-non-fulfilment/non-fulfilment-result.handler';
import { CreditTermResultHandler } from './credit-term/credit-term-result.handler';
import { TradingPointResultHandler } from './trading-point/trading-point-result.handler';
import { ReservationTermResultHandler } from './reservation-term/reservation-term-result.handler';
import { TransferResultHandler } from './transfer/transfer-result.handler';
import { SqlResultStore } from './sql-result-store';
import type { NewResultRow, RequestRow, ResultStore } from './result-store';
import { loggerCtx } from './types';

export interface ResultMessage {
    value: string | null;
    key: string | null;
    partition: number;
    offset: string;
}

export type HandleOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate' | 'foreign';

interface LockResult {
    outcome: HandleOutcome | 'unknown';
    resolved: RequestRow | null;
}

const MAX_STORED_REASON = 1000;
export const MAX_RAW_PAYLOAD = 32768;

// A truncated body cannot be redriven, so an oversized one is not stored.
function storableRaw(value: string | null): string | null {
    return value !== null && value.length <= MAX_RAW_PAYLOAD ? value : null;
}

// One transaction per message under the order lock; the offset is committed by the caller only after this resolves.
@Injectable()
export class ApprovalResultService {
    constructor(
        private readonly store: SqlResultStore,
        private readonly eventBus: EventBus,
        private readonly requestContextService: RequestContextService,
        private readonly planResults: PlanResultHandler,
        private readonly planCancels: PlanCancelResultHandler,
        private readonly sliceSets: SliceSetResultHandler,
        private readonly transferResults: TransferResultHandler,
        private readonly grantResults: GrantResultHandler,
        private readonly creditTermResults: CreditTermResultHandler,
        private readonly tradingPointResults: TradingPointResultHandler,
        private readonly limitResults: ContractLimitResultHandler,
        private readonly partnerCreditResults: PartnerCreditResultHandler,
        private readonly rebateResults: RebateAgreementResultHandler,
        private readonly reservationTermResults: ReservationTermResultHandler,
        private readonly taskCloses: TerritoryTaskCloseHandler,
        private readonly reviewCloses: PlanReviewCloseHandler,
        private readonly decisionCloses: CommitmentDecisionCloseHandler,
        private readonly followupCloses: PartnerFollowupCloseHandler,
        private readonly emptyCloses: PartnerEmptyCloseHandler,
        private readonly termCloses: ContractTermCloseHandler,
        private readonly noticeCloses: SignedCopyNoticeCloseHandler,
        private readonly nonFulfilmentResults: NonFulfilmentResultHandler,
        private readonly equipmentSettlementResults: EquipmentSettlementResultHandler,
    ) {}

    async handle(message: ResultMessage, txCtx?: RequestContext): Promise<HandleOutcome> {
        const ctx = txCtx ?? (await this.requestContextService.create({ apiType: 'admin' }));
        const closed = await this.taskCloses.tryHandle(ctx, message.value);
        if (closed) return closed;
        const reviewClosed = await this.reviewCloses.tryHandle(ctx, message.value);
        if (reviewClosed) return reviewClosed;
        const decisionClosed = await this.decisionCloses.tryHandle(ctx, message.value);
        if (decisionClosed) return decisionClosed;
        const followupClosed = await this.followupCloses.tryHandle(ctx, message.value);
        if (followupClosed) return followupClosed;
        const emptyClosed = await this.emptyCloses.tryHandle(ctx, message.value);
        if (emptyClosed) return emptyClosed;
        const termClosed = await this.termCloses.tryHandle(ctx, message.value);
        if (termClosed) return termClosed;
        const noticeClosed = await this.noticeCloses.tryHandle(ctx, message.value);
        if (noticeClosed) return noticeClosed;
        const plan = await this.planResults.tryHandle(ctx, message.value);
        if (plan) return plan;
        const cancel = await this.planCancels.tryHandle(ctx, message.value);
        if (cancel) return cancel;
        const sliceSet = await this.sliceSets.tryHandle(ctx, message.value);
        if (sliceSet) return sliceSet;
        const transfer = await this.transferResults.tryHandle(ctx, message.value);
        if (transfer) return transfer;
        const grant = await this.grantResults.tryHandle(ctx, message.value);
        if (grant) return grant;
        const point = await this.tradingPointResults.tryHandle(ctx, message.value);
        if (point) return point;
        const term = await this.creditTermResults.tryHandle(ctx, message.value);
        if (term) return term;
        const limit = await this.limitResults.tryHandle(ctx, message.value);
        if (limit) return limit;
        const partnerCredit = await this.partnerCreditResults.tryHandle(ctx, message.value);
        if (partnerCredit) return partnerCredit;
        const rebate = await this.rebateResults.tryHandle(ctx, message.value);
        if (rebate) return rebate;
        const equipmentSettlement = await this.equipmentSettlementResults.tryHandle(
            ctx,
            message.value,
        );
        if (equipmentSettlement) return equipmentSettlement;
        const nonFulfilment = await this.nonFulfilmentResults.tryHandle(ctx, message.value);
        if (nonFulfilment) return nonFulfilment;
        const reservationTerm = await this.reservationTermResults.tryHandle(ctx, message.value);
        if (reservationTerm) return reservationTerm;
        return handleResultMessage(this.store, this.eventBus, ctx, message);
    }
}

function rejectedRow(
    message: ResultMessage,
    reason: string,
    parsed: { eventId?: string; approvalId?: string },
): NewResultRow {
    return {
        eventId: parsed.eventId ?? `invalid:${message.partition}:${message.offset}`,
        approvalId: parsed.approvalId ?? message.key ?? '',
        requestUuid: null,
        eventType: 'unknown',
        outcome: 'unknown',
        entityVersion: null,
        status: 'rejected',
        reason: reason.slice(0, MAX_STORED_REASON),
        rawPayload: storableRaw(message.value),
    };
}

function lateReason(outcome: string, current: ApprovalState | null): string {
    return current === 'NEEDS_MANAGER_DECISION'
        ? `${outcome} but the order awaits a manager decision`
        : `${outcome} but the order is already ${String(current).toLowerCase()}`;
}

function rowFor(
    event: ApprovalEvent,
    request: RequestRow,
    status: NewResultRow['status'],
    reason: string | null,
    rawPayload: string | null = null,
): NewResultRow {
    return {
        eventId: event.eventId,
        approvalId: event.payload.approvalId,
        requestUuid: request.uuid,
        eventType: event.eventType,
        outcome: event.payload.outcome,
        entityVersion: event.entityVersion,
        status,
        reason,
        rawPayload,
    };
}

export async function handleResultMessage(
    store: ResultStore,
    eventBus: Pick<EventBus, 'publish'>,
    ctx: RequestContext,
    message: ResultMessage,
): Promise<HandleOutcome> {
    const parsed = parseApprovalMessage(message.value);
    if (!parsed.ok) {
        Logger.error(`Rejected an approval message: ${parsed.reason}`, loggerCtx);
        await store.insertResult(ctx, rejectedRow(message, parsed.reason, parsed));
        return 'rejected';
    }
    const { event } = parsed;
    const orderId = await store.findOrderId(ctx, event.payload.approvalId, event.causationId);
    if (orderId === null) return storeUnknown(store, ctx, message, event);

    const result = await store.inOrderLock(ctx, orderId, async (tx): Promise<LockResult> => {
        const request = await tx.findRequest(event.payload.approvalId, event.causationId);
        if (!request) return { outcome: 'unknown' as const, resolved: null };
        const ownCancel =
            event.payload.outcome === 'cancelled' &&
            request.cancelKey !== null &&
            event.causationId === request.cancelKey;
        const decision = decideResult({
            entityId: event.entityId,
            orderUuid: request.orderUuid,
            entityVersion: event.entityVersion,
            requestVersion: request.version,
            currentVersion: await tx.currentVersion(request.orderUuid, request.approvalType),
            requestStatus:
                ownCancel && request.status === 'completed' ? 'accepted' : request.status,
            withdrawn: request.cancelKey !== null && !ownCancel,
        });
        if (decision.kind !== 'apply') {
            const status = decision.kind === 'stale' ? 'stale' : 'rejected';
            if (decision.kind === 'stale') Logger.warn(decision.reason, loggerCtx);
            const raw = status === 'rejected' ? storableRaw(message.value) : null;
            const inserted = await tx.insertResult(
                rowFor(event, request, status, decision.reason, raw),
            );
            return { outcome: inserted ? status : ('duplicate' as const), resolved: null };
        }
        const current = await tx.orderApprovalState(request.orderId);
        const late =
            ownCancel || current === 'AWAITING_APPROVAL'
                ? null
                : lateReason(event.payload.outcome, current);
        if (late) Logger.warn(`Order ${request.orderId}: ${late}`, loggerCtx);
        const note = ownCancel ? 'cancelled by this system' : late;
        if (!(await tx.insertResult(rowFor(event, request, 'applied', note)))) {
            return { outcome: 'duplicate' as const, resolved: null };
        }
        if (ownCancel) {
            await tx.completeRequest({
                id: request.id,
                approvalId: event.payload.approvalId,
                outcome: 'cancelled',
                reason: request.cancelReason,
            });
            return { outcome: 'applied' as const, resolved: null };
        }
        const comment = lastDecisionComment(event.payload.decisions);
        const outcome = event.payload.outcome;
        await tx.completeRequest({
            id: request.id,
            approvalId: event.payload.approvalId,
            outcome,
            reason: comment,
        });
        if (current === 'AWAITING_APPROVAL') {
            const next = computeOrderApproval(await tx.latestRequests(request.orderId), {
                holds: await tx.holds(request.orderId),
            });
            await tx.writeOrderState(request.orderId, next.state, next.reason, next.detail);
        }
        return { outcome: 'applied' as const, resolved: request };
    });
    if (result.resolved) {
        await eventBus.publish(
            new OrderApprovalResolvedEvent(
                ctx,
                result.resolved.orderId,
                result.resolved.orderUuid,
                event.payload.outcome,
                result.resolved.approvalType,
            ),
        );
    }
    return result.outcome === 'unknown' ? storeUnknown(store, ctx, message, event) : result.outcome;
}

async function storeUnknown(
    store: ResultStore,
    ctx: RequestContext,
    message: ResultMessage,
    event: ApprovalEvent,
): Promise<HandleOutcome> {
    Logger.debug(`No request for approval ${event.payload.approvalId}`, loggerCtx);
    const reason = 'No request matches this approval';
    await store.insertResult(ctx, {
        ...rejectedRow(message, reason, { eventId: event.eventId }),
        status: 'foreign',
        approvalId: event.payload.approvalId,
        eventType: event.eventType,
        outcome: event.payload.outcome,
        entityVersion: event.entityVersion,
    });
    return 'foreign';
}
