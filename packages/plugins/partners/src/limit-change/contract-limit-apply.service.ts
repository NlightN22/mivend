import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, EventBus } from '@vendure/core';
import {
    Contract,
    ContractAmendmentService,
    ContractVersionedEvent,
    localIsoDay,
} from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';
import { Counterparty } from '@mivend/plugin-counterparty';

import { staleReason } from './contract-limit-stale-check';
import type { StaleOutcome } from './contract-limit-stale-check';
import { ContractLimitStateService } from './contract-limit-state.service';
import { ContractLimitChangeRequest } from '../entities/contract-limit-change-request.entity';
import type { ContractLimitChangeLine } from '../entities/contract-limit-change-request.entity';

export type LimitChangeOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface LimitChangeDecision {
    requestId: number;
    version: number;
    outcome: LimitChangeOutcome;
    comment: string | null;
    approvalId?: string | null;
}

export type LimitChangeDecisionResult =
    | { applied: true }
    | { applied: false; reason: string; stale?: true };

const MAX_REASON = 1000;

// The one place an approved limit change reaches contracts: version bump, amendment and snapshot under the contract lock.
@Injectable()
export class ContractLimitApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly amendments: ContractAmendmentService,
        private readonly eventBus: EventBus,
        private readonly states: ContractLimitStateService,
    ) {}

    withRequestLock<T>(
        ctx: RequestContext,
        requestId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `contract-limit-request:${requestId}`, work);
    }

    async applyDecision(
        ctx: RequestContext,
        input: LimitChangeDecision,
    ): Promise<LimitChangeDecisionResult> {
        return this.withRequestLock(ctx, input.requestId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, ContractLimitChangeRequest);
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
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE contract_limit_change_target SET "open" = false WHERE "requestId" = $1`,
                [row.id],
            );
            return row.status === 'stale'
                ? { applied: false, reason: row.statusReason ?? 'stale', stale: true }
                : { applied: true };
        });
    }

    // Partner (else counterparty) lock first, then the contract locks: caps are judged on the values stored now.
    private async applyApproved(
        ctx: RequestContext,
        row: ContractLimitChangeRequest,
    ): Promise<StaleOutcome | null> {
        const [link] = await ctxQuery<Array<{ partnerId: number }>>(
            this.connection,
            ctx,
            `SELECT "partnerId" FROM partner_counterparty WHERE "counterpartyId" = $1 AND "validTo" IS NULL LIMIT 1`,
            [row.counterpartyId],
        );
        const key = link
            ? `contract-limit-partner:${link.partnerId}`
            : `contract-limit-counterparty:${row.counterpartyId}`;
        return withAggregateLock(this.connection, ctx, key, async tx => {
            const counterparty = await this.connection
                .getRepository(tx, Counterparty)
                .findOneOrFail({ where: { id: row.counterpartyId } });
            const lines = row.payload.lines
                .filter(l => l.contractId !== null)
                .sort((a, b) => Number(a.contractId) - Number(b.contractId));
            const reason = staleReason(await this.states.load(tx, counterparty), lines);
            if (reason) return reason;
            for (const line of lines) await this.applyLine(tx, line, row);
            return null;
        });
    }

    applyLine(
        ctx: RequestContext,
        line: ContractLimitChangeLine,
        request: { number: string },
    ): Promise<void> {
        return withAggregateLock(this.connection, ctx, `contract:${line.contractId}`, async tx => {
            const repo = this.connection.getRepository(tx, Contract);
            const contract = await repo.findOneOrFail({ where: { id: line.contractId as number } });
            const before: Record<string, unknown> = {};
            const after: Record<string, unknown> = {};
            const limit = line.requestedLimit.toFixed(2);
            if (line.requestedLimit !== line.currentLimit) {
                before.creditLimit = contract.creditLimit;
                after.creditLimit = limit;
                contract.creditLimit = limit;
            }
            if (line.requestedDebtDays !== line.currentDebtDays) {
                before.debtDaysLimit = contract.debtDaysLimit;
                after.debtDaysLimit = line.requestedDebtDays;
                contract.debtDaysLimit = line.requestedDebtDays;
            }
            if (Object.keys(after).length === 0) return;
            contract.version += 1;
            contract.creditChangeVersion = contract.version;
            contract.intendedCreditLimit = contract.creditLimit;
            contract.intendedDebtDaysLimit = contract.debtDaysLimit;
            contract.intendedVersion = contract.version;
            const saved = await repo.save(contract);
            await this.amendments.append(tx, {
                contractId: Number(contract.id),
                type: 'limit-change',
                effectiveFrom: localIsoDay(),
                beforeValues: before,
                afterValues: after,
                reason: `Approved limit change ${request.number}`,
            });
            this.eventBus.publish(new ContractVersionedEvent(tx, saved.uuid, saved.version));
        });
    }
}
