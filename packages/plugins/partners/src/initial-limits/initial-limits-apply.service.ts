import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { ContractLimitApplyService } from '../limit-change/contract-limit-apply.service';
import { PartnerStructureLogService } from '../partner-structure-log.service';
import {
    InitialLimitsPlanService,
    type PaymentCycleLookup,
    type PlannedCounterparty,
} from './initial-limits-plan.service';

export const INITIAL_LIMITS_REASON = 'Initial credit limit';

export interface AppliedCounterparty {
    counterpartyId: number;
    contractId: number;
    limitFrom: string | null;
    limitTo: string;
    termDaysFrom: number | null;
    termDaysTo: number;
}

export interface PartnerApplyResult {
    partnerId: number;
    status: 'applied' | 'skipped';
    reason?: string;
    limitTo?: string;
    termDaysTo?: number;
    counterparties: AppliedCounterparty[];
}

const minorText = (minor: bigint): string =>
    `${minor / 100n}.${(minor % 100n).toString().padStart(2, '0')}`;

// Direct apply (no approval, owner decision 2026-12-26): the same contract write and ERP snapshot as an approved change.
@Injectable()
export class InitialLimitsApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: InitialLimitsPlanService,
        private readonly contractApply: ContractLimitApplyService,
        private readonly log: PartnerStructureLogService,
    ) {}

    async apply(
        ctx: RequestContext,
        partnerIds: number[],
        options: { paymentCycles?: PaymentCycleLookup; groupErpIds?: string[] } = {},
    ): Promise<PartnerApplyResult[]> {
        const { groupErpIds } = options;
        const lookup = await this.resolveCyclesBeforeLocks(
            ctx,
            partnerIds,
            options.paymentCycles,
            groupErpIds,
        );
        const results: PartnerApplyResult[] = [];
        for (const partnerId of [...new Set(partnerIds)].sort((a, b) => a - b)) {
            results.push(await this.applyPartner(ctx, partnerId, lookup, groupErpIds));
        }
        return results;
    }

    // The analytics call can take a while: it is made once here, so no lock or connection waits for it.
    private async resolveCyclesBeforeLocks(
        ctx: RequestContext,
        partnerIds: number[],
        paymentCycles?: PaymentCycleLookup,
        groupErpIds?: string[],
    ): Promise<PaymentCycleLookup | undefined> {
        if (!paymentCycles) return undefined;
        const known = new Map<string, number>();
        const asked = new Set<string>();
        const cached: PaymentCycleLookup = async ids => {
            const missing = ids.filter(id => !asked.has(id));
            if (missing.length > 0) {
                for (const [id, days] of await paymentCycles(missing)) known.set(id, days);
                for (const id of missing) asked.add(id);
            }
            return new Map(
                ids.flatMap(id => (known.has(id) ? [[id, known.get(id) as number]] : [])),
            );
        };
        await this.plans.plan(ctx, { partnerIds, paymentCycles: cached, groupErpIds });
        return cached;
    }

    // Under the partner lock every approved change takes, the candidate rule is judged again on the values stored now.
    private applyPartner(
        ctx: RequestContext,
        partnerId: number,
        paymentCycles?: PaymentCycleLookup,
        groupErpIds?: string[],
    ): Promise<PartnerApplyResult> {
        return withAggregateLock(
            this.connection,
            ctx,
            `contract-limit-partner:${partnerId}`,
            async tx => {
                const [planned] = await this.plans.plan(tx, {
                    partnerIds: [partnerId],
                    paymentCycles,
                    groupErpIds,
                });
                if (!planned) {
                    return {
                        partnerId,
                        status: 'skipped',
                        reason: 'not a candidate any more',
                        counterparties: [],
                    };
                }
                const items = planned.counterparties
                    .filter(
                        (c): c is PlannedCounterparty & { contractId: number } =>
                            c.apply === 'auto' && c.contractId !== null,
                    )
                    .sort((a, b) => a.contractId - b.contractId);
                if (items.length === 0) {
                    return {
                        partnerId,
                        status: 'skipped',
                        reason: 'nothing to apply',
                        counterparties: [],
                    };
                }
                const applied: AppliedCounterparty[] = [];
                for (const item of items) {
                    const limitTo = minorText(item.proposal.amountMinor);
                    await this.contractApply.applyLine(
                        tx,
                        {
                            level: 'contract',
                            subjectId: String(item.counterpartyId),
                            contractId: item.contractId,
                            name: item.name,
                            currentLimit: Number(item.currentLimit ?? 0),
                            requestedLimit: Number(limitTo),
                            currentDebtDays: item.currentDebtDays ?? 0,
                            requestedDebtDays: item.proposal.termDays,
                        },
                        INITIAL_LIMITS_REASON,
                    );
                    applied.push({
                        counterpartyId: item.counterpartyId,
                        contractId: item.contractId,
                        limitFrom: item.currentLimit,
                        limitTo,
                        termDaysFrom: item.currentDebtDays,
                        termDaysTo: item.proposal.termDays,
                    });
                }
                const limitTo = minorText(planned.rollup.amountMinor);
                const termDaysTo = planned.rollup.termDays as number;
                await ctxQuery(
                    this.connection,
                    tx,
                    `UPDATE partner SET "creditLimitAmount" = $2::numeric, "creditTermDays" = $3, "updatedAt" = now() WHERE id = $1`,
                    [partnerId, limitTo, termDaysTo],
                );
                await this.log.record(tx, {
                    operation: 'credit-change',
                    reason: `${INITIAL_LIMITS_REASON}: limit empty -> ${limitTo}, term days empty -> ${termDaysTo}`,
                    partnerIds: [partnerId],
                    counterpartyIds: applied.map(a => a.counterpartyId),
                    details: {
                        creditLimitFrom: null,
                        creditLimitTo: limitTo,
                        creditTermDaysFrom: null,
                        creditTermDaysTo: termDaysTo,
                    },
                });
                return {
                    partnerId,
                    status: 'applied',
                    limitTo,
                    termDaysTo,
                    counterparties: applied,
                };
            },
        );
    }
}
