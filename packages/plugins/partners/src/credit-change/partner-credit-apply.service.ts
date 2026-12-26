import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { PartnerCreditChangeRequest } from '../entities/partner-credit-change-request.entity';
import { Partner } from '../entities/partner.entity';
import { PartnerStructureLogService } from '../partner-structure-log.service';
import { ContractLimitApplyService } from '../limit-change/contract-limit-apply.service';
import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import { PartnerCreditLevelsService } from './partner-credit-levels.service';
import { partnerCreditLinesStaleReason } from './partner-credit-lines-stale';
import { PartnerCreditStateService } from './partner-credit-state.service';
import { partnerCreditStaleReason } from './partner-credit-stale-check';
import type { PartnerCreditStaleOutcome } from './partner-credit-stale-check';
import type { PartnerCreditState } from './partner-credit-caps';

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
        private readonly levels: PartnerCreditLevelsService,
        private readonly contractApply: ContractLimitApplyService,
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
                const lineStale = await this.judgeLines(tx, row, state);
                if (lineStale) return lineStale;
                await this.write(tx, partner, row);
                await this.writeContracts(tx, row);
                return null;
            },
        );
    }

    private async judgeLines(
        ctx: RequestContext,
        row: PartnerCreditChangeRequest,
        state: PartnerCreditState,
    ): Promise<PartnerCreditStaleOutcome | null> {
        const ids = (row.payload.lines ?? [])
            .filter(l => l.kind === 'counterparty')
            .map(l => l.subjectId);
        if (ids.length === 0) return null;
        const loaded = await this.levels.load(ctx, row.partnerId, ids);
        const members = await this.levels.memberCount(ctx, row.partnerId, ids);
        return partnerCreditLinesStaleReason(
            loaded,
            members,
            ids.length,
            { amountMinor: state.amountMinor, termDays: state.termDays },
            row.payload,
        );
    }

    // Contract locks are taken in id order, inside the partner lock held by the caller.
    private async writeContracts(
        ctx: RequestContext,
        row: PartnerCreditChangeRequest,
    ): Promise<void> {
        const lines = (row.payload.lines ?? [])
            .filter(l => l.kind === 'contract')
            .sort((a, b) => a.subjectId - b.subjectId);
        for (const l of lines) {
            await this.contractApply.applyLine(
                ctx,
                {
                    level: 'contract',
                    subjectId: l.externalId,
                    contractId: l.subjectId,
                    name: l.name,
                    currentLimit: parseLimitMinor(l.currentAmount) / 100,
                    requestedLimit: parseLimitMinor(l.requestedAmount) / 100,
                    currentDebtDays: l.currentTermDays,
                    requestedDebtDays: l.requestedTermDays,
                },
                `Approved limit change ${row.number}`,
            );
        }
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
            counterpartyIds: (payload.lines ?? [])
                .filter(l => l.kind === 'counterparty')
                .map(l => l.subjectId),
            details: {
                creditLimitFrom: payload.currentAmount,
                creditLimitTo: payload.requestedAmount,
                creditTermDaysFrom: payload.currentTermDays,
                creditTermDaysTo: payload.requestedTermDays,
            },
        });
    }
}
