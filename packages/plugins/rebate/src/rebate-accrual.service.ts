import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { bookWindow, type AccrualOutcome, type AccrualWindow } from './rebate-accrual-window';
import {
    loadRebateBasis,
    partnerLockKey,
    rebateRefLockKey,
    type RebateBasis,
    type RebateRef,
} from './rebate-basis';
import { acceptanceMissing, type AcceptanceGate } from './rebate-acceptance-gate';
import { RebateFactPort } from './rebate-fact-source';
import { RebateOverlapShareService } from './overlap/rebate-overlap-share.service';
import { scopeOwnerOf } from './rebate-turnover-filter';
import { currentWindow, countedSince, measureRebate } from './rebate-measure';
import type { SettlementPeriod } from './rebate-periods';

export type { AccrualOutcome };

// One slice per run: the whole-turnover accrual is recomputed and only the difference is booked, so a repeat run adds nothing and a return books a linked reversal.
@Injectable()
export class RebateAccrualService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
        private readonly overlap?: RebateOverlapShareService,
    ) {}

    accrue(ctx: RequestContext, agreementUuid: string, asOf: string): Promise<AccrualOutcome> {
        return this.book(ctx, { kind: 'agreement', uuid: agreementUuid }, asOf);
    }

    accrueParticipation(
        ctx: RequestContext,
        programUuid: string,
        participationUuid: string,
        asOf: string,
        gate?: AcceptanceGate,
    ): Promise<AccrualOutcome> {
        return this.book(
            ctx,
            { kind: 'participation', uuid: participationUuid, programUuid, gate },
            asOf,
        );
    }

    // The partner lock comes first, as in filing and joining: an overlap decision never lands between two documents of one partner.
    private async book(ctx: RequestContext, ref: RebateRef, asOf: string): Promise<AccrualOutcome> {
        const early = await loadRebateBasis(this.connection, ctx, ref);
        if (!early) return 'skipped';
        return withAggregateLock(this.connection, ctx, partnerLockKey(early.partnerUuid), txCtx =>
            this.bookLocked(txCtx, ref, asOf),
        );
    }

    private bookLocked(ctx: RequestContext, ref: RebateRef, asOf: string): Promise<AccrualOutcome> {
        return withAggregateLock(this.connection, ctx, rebateRefLockKey(ref), async txCtx => {
            const basis = await loadRebateBasis(this.connection, txCtx, ref);
            if (!basis || basis.status !== 'active') return 'skipped';
            if (basis.unsupportedPolicy) {
                Logger.warn(
                    `Rebate accrual of participation ${basis.uuid} skipped: budget policy ${basis.unsupportedPolicy} is not implemented`,
                    'Rebate',
                );
                return 'skipped';
            }
            // The turnover is recomputed whole, so the first run after the acceptance books the period from its start.
            if (await acceptanceMissing(this.connection, txCtx, ref, basis.partnerUuid)) {
                return 'terms-not-accepted';
            }
            // The base is fixed only after the interval, so a growth rebate is not accrued; settlement pays it.
            if (basis.growth) return 'unchanged';
            const to = asOf < basis.periodTo ? asOf : basis.periodTo;
            // An exit cuts the turnover, not the slice date: a backdated exit still books its correction.
            const factTo = basis.exitedOn && basis.exitedOn < to ? basis.exitedOn : to;
            if (factTo < countedSince(basis.periodFrom, basis.countedFrom)) return 'skipped';
            const window = currentWindow(basis, factTo, factTo);
            // The days of an ended interval after the last run are booked before the next one starts.
            if (window.from > basis.periodFrom && basis.assortment) {
                await this.closePrevious(txCtx, basis, window.from);
            }
            return this.bookFact(txCtx, basis, { from: window.from, to: null }, window, to);
        });
    }

    private async closePrevious(
        ctx: RequestContext,
        basis: RebateBasis,
        currentFrom: string,
    ): Promise<void> {
        const dayBefore = new Date(Date.parse(`${currentFrom}T00:00:00Z`) - 86_400_000)
            .toISOString()
            .slice(0, 10);
        const previous = currentWindow(basis, dayBefore, dayBefore);
        const [settled] = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM rebate_settlement WHERE "agreementUuid" = $1 AND "periodFrom" = $2 LIMIT 1`,
            [basis.uuid, previous.from],
        );
        if (!settled) await this.bookFact(ctx, basis, previous, previous, previous.to);
    }

    private async bookFact(
        ctx: RequestContext,
        basis: RebateBasis,
        window: AccrualWindow,
        counted: SettlementPeriod,
        to: string,
    ): Promise<AccrualOutcome> {
        const owner = scopeOwnerOf(basis);
        const fact = await measureRebate(this.facts, ctx, basis, counted.from, counted.to, owner);
        const overlap = this.overlap;
        if (fact)
            return bookWindow(
                this.connection,
                ctx,
                basis,
                window,
                to,
                fact,
                overlap &&
                    ((cumulative, base) =>
                        overlap.adjust(ctx, basis, { cumulative, base }, counted.to)),
            );
        // Outside the program scope is not participating: nothing new, nothing booked is reversed.
        const outside =
            basis.programUuid && (await this.facts.isOutsideScope(ctx, owner, basis.partnerUuid));
        return outside ? 'skipped' : 'unknown';
    }
}
