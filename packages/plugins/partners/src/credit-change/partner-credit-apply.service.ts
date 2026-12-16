import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { PartnerCreditChangeRequest } from '../entities/partner-credit-change-request.entity';
import { Partner } from '../entities/partner.entity';
import { PartnerStructureLogService } from '../partner-structure-log.service';
import { PartnerCreditStateService } from './partner-credit-state.service';
import { partnerCreditStaleReason } from './partner-credit-stale-check';
import type { PartnerCreditStaleOutcome } from './partner-credit-stale-check';

export type PartnerCreditOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface PartnerCreditDecision {
    requestId: number;
    version: number;
    outcome: PartnerCreditOutcome;
    comment: string | null;
    approvalId?: string | null;
}

export type PartnerCreditDecisionResult =
    | { applied: true }
    | { applied: false; reason: string; stale?: true };

const MAX_REASON = 1000;

export const partnerCreditPartnerLockKey = (partnerId: number): string =>
    `contract-limit-partner:${partnerId}`;

// The one place an approved credit change reaches the partner: caps and baseline re-judged under the partner lock, one log row.
@Injectable()
export class PartnerCreditApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly states: PartnerCreditStateService,
        private readonly log: PartnerStructureLogService,
    ) {}

    withRequestLock<T>(
        ctx: RequestContext,
        requestId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `partner-credit-request:${requestId}`, work);
    }

    applyDecision(
        ctx: RequestContext,
        input: PartnerCreditDecision,
    ): Promise<PartnerCreditDecisionResult> {
        return this.withRequestLock(ctx, input.requestId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, PartnerCreditChangeRequest);
            const row = await repo.findOneOrFail({
                where: { id: input.requestId },
                lock: { mode: 'pessimistic_write' },
            });
            if (row.status !== 'submitted') {
                return { applied: false, reason: `The request is already ${row.status}` };
            }
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            row.decidedAt = new Date();
            row.approvalId = input.approvalId ?? row.approvalId;
            row.statusReason = input.comment?.slice(0, MAX_REASON) ?? null;
            if (input.outcome === 'approved') {
                const stale = await this.applyApproved(txCtx, row);
                if (stale) {
                    row.status = 'stale';
                    row.statusReason = stale.text.slice(0, MAX_REASON);
                    row.payload = {
                        ...row.payload,
                        stale: { code: stale.code, facts: stale.facts },
                    };
                }
            }
            if (row.status === 'submitted') row.status = input.outcome;
            await repo.save(row);
            return row.status === 'stale'
                ? { applied: false, reason: row.statusReason ?? 'stale', stale: true }
                : { applied: true };
        });
    }

    // The partner lock first (the one the contract limit apply takes), then the partner row.
    private applyApproved(
        ctx: RequestContext,
        row: PartnerCreditChangeRequest,
    ): Promise<PartnerCreditStaleOutcome | null> {
        return withAggregateLock(
            this.connection,
            ctx,
            partnerCreditPartnerLockKey(row.partnerId),
            async tx => {
                const { partner, state } = await this.states.load(tx, row.partnerId, true);
                const stale = partnerCreditStaleReason(partner, state, row.payload);
                if (stale) return stale;
                await this.write(tx, partner, row);
                return null;
            },
        );
    }

    // Only the figures the request changes are assigned; the other keeps the value read under the lock, and the entity save writes the changed columns.
    private async write(
        ctx: RequestContext,
        partner: Partner,
        row: PartnerCreditChangeRequest,
    ): Promise<void> {
        const { payload } = row;
        if (payload.requestedAmount !== payload.currentAmount) {
            partner.creditLimitAmount = payload.requestedAmount;
        }
        if (payload.requestedTermDays !== payload.currentTermDays) {
            partner.creditTermDays = payload.requestedTermDays;
        }
        await this.connection.getRepository(ctx, Partner).save(partner);
        await this.log.record(ctx, {
            operation: 'credit-change',
            reason: `Approved partner credit change ${row.number}`,
            partnerIds: [row.partnerId],
            counterpartyIds: [],
            details: {
                creditLimitFrom: payload.currentAmount,
                creditLimitTo: payload.requestedAmount,
                creditTermDaysFrom: payload.currentTermDays,
                creditTermDaysTo: payload.requestedTermDays,
            },
        });
    }
}
