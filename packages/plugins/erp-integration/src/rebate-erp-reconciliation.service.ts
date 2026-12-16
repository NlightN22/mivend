import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake } from 'shared';

import { loadFacts, type FactsScope } from './rebate-erp-reconciliation-facts';
import {
    anomaliesOf,
    oldestUnansweredDays,
    stateOf,
    summarize,
    type AnomalyKind,
    type ExchangeState,
    type SummaryGroup,
} from './rebate-erp-reconciliation';

export interface RebateErpSummary {
    unansweredDays: number;
    oldestUnansweredDays: number | null;
    rows: SummaryGroup[];
}

export interface RebateErpAnomalyRow {
    settlementUuid: string;
    number: string;
    kind: 'regular' | 'recovery';
    anomaly: AnomalyKind;
    state: ExchangeState;
    periodTo: string;
    currency: string;
    amount: number;
    partnerId: string | null;
    partnerName: string | null;
    sentAt: Date | null;
    detail: string | null;
    canResend: boolean;
}

export interface RebateErpAnomalyInput extends FactsScope {
    anomaly?: string | null;
    take?: number | null;
    skip?: number | null;
}

// Mivend's own view of what it handed to the ERP: read only, nothing here waits for or acts on an answer.
@Injectable()
export class RebateErpReconciliationService {
    constructor(private readonly connection: TransactionalConnection) {}

    async summary(
        ctx: RequestContext,
        scope: FactsScope,
        unansweredDays: number,
        now = new Date(),
    ): Promise<RebateErpSummary> {
        const facts = await loadFacts(this.connection, ctx, scope);
        return {
            unansweredDays,
            oldestUnansweredDays: oldestUnansweredDays(facts, now),
            rows: summarize(facts),
        };
    }

    async anomalies(
        ctx: RequestContext,
        input: RebateErpAnomalyInput,
        unansweredDays: number,
        now = new Date(),
    ): Promise<{ items: RebateErpAnomalyRow[]; totalItems: number }> {
        const facts = await loadFacts(this.connection, ctx, input);
        const all = facts.flatMap(f =>
            anomaliesOf(f, now, unansweredDays)
                .filter(a => !input.anomaly || a.kind === input.anomaly)
                .map(a => ({
                    settlementUuid: f.uuid,
                    number: f.number,
                    kind: f.kind,
                    anomaly: a.kind,
                    state: stateOf(f),
                    periodTo: f.periodTo,
                    currency: f.currency,
                    amount: f.amount,
                    partnerId: f.partnerId,
                    partnerName: f.partnerName,
                    sentAt: f.sentAt,
                    detail: a.detail,
                    canResend: f.transferStatus === 'rejected',
                })),
        );
        const skip = clampSkip(input.skip ?? undefined);
        const take = clampTake(input.take ?? undefined);
        return { items: all.slice(skip, skip + take), totalItems: all.length };
    }
}
