import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { todayIso } from '../date-today';
import { PartnerRefusalError } from '../partner-errors';
import { PartnerReadService } from '../partner-read.service';
import { PartnerScopeService } from '../partner-scope.service';
import { PartnerRiskEvent } from './entities/partner-risk-event.entity';
import { PartnerRiskState } from './entities/partner-risk-state.entity';
import { PartnerRiskFiguresService } from './partner-risk-figures.service';
import { PartnerRiskRuleService } from './partner-risk-rule.service';
import { calculateLevel } from './risk-calculation';
import { isRiskLevel, type RiskLevel } from './risk-levels';
import {
    durationLimits,
    type ExpertSetBy,
    planExpiry,
    planLower,
    planRaise,
    planRecalculation,
    raiseEnd,
    type RiskStateValues,
} from './risk-rules';

export const partnerRiskLockKey = (partnerId: number): string => `partner-risk:${partnerId}`;
const MAX_REASON = 1000;
const EVENT_TAKE = 50;
const EXPIRY_PAGE = 100;

export interface PartnerRiskView {
    partnerId: number;
    calculatedLevel: RiskLevel;
    expertLevel: RiskLevel | null;
    expertUntil: string | null;
    expertSetBy: ExpertSetBy | null;
    effectiveLevel: RiskLevel;
    events: PartnerRiskEvent[];
}

type Decide = (
    state: RiskStateValues,
    txCtx: RequestContext,
) => Promise<{
    next: RiskStateValues;
    kind: string;
    reason: string | null;
    until: string | null;
} | null>;

const asValues = (row: PartnerRiskState | null): RiskStateValues => ({
    calculatedLevel: isRiskLevel(row?.calculatedLevel) ? row.calculatedLevel : 'low',
    expertLevel: isRiskLevel(row?.expertLevel) ? row.expertLevel : null,
    expertUntil: row?.expertUntil ?? null,
    expertSetBy:
        row?.expertSetBy === 'manager' || row?.expertSetBy === 'security' ? row.expertSetBy : null,
    effectiveLevel: isRiskLevel(row?.effectiveLevel) ? row.effectiveLevel : 'low',
});

// The one writer of the partner risk level: every change locks the partner, re-reads the row and appends an event.
@Injectable()
export class PartnerRiskService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly scopes: PartnerScopeService,
        private readonly rules: PartnerRiskRuleService,
        private readonly figures: PartnerRiskFiguresService,
    ) {}

    async read(ctx: RequestContext, partnerId: number): Promise<PartnerRiskView> {
        await this.assertVisible(ctx, partnerId);
        const row = await this.connection
            .getRepository(ctx, PartnerRiskState)
            .findOne({ where: { partnerId } });
        const events = await this.connection.getRepository(ctx, PartnerRiskEvent).find({
            where: { partnerId },
            order: { id: 'DESC' },
            take: EVENT_TAKE,
        });
        return { partnerId, ...asValues(row), events };
    }

    raise(
        ctx: RequestContext,
        input: { partnerId: number; level: RiskLevel; until: string | null; reason: string },
    ): Promise<PartnerRiskView> {
        const reason = this.reasonOf(input.reason);
        return this.change(ctx, input.partnerId, async (state, txCtx) => {
            const limits = durationLimits(await this.rules.list(txCtx));
            const end = raiseEnd(todayIso(), input.until, limits);
            return {
                next: planRaise(state, input.level, end, this.sourceOf(txCtx)),
                kind: 'raise',
                reason,
                until: end,
            };
        });
    }

    lower(
        ctx: RequestContext,
        input: { partnerId: number; level: RiskLevel; reason: string },
    ): Promise<PartnerRiskView> {
        const reason = this.reasonOf(input.reason);
        return this.change(ctx, input.partnerId, (state, txCtx) =>
            Promise.resolve({
                next: planLower(state, input.level, this.isSecurity(txCtx)),
                kind: 'lower',
                reason,
                until: null,
            }),
        );
    }

    async recalculate(ctx: RequestContext, partnerId: number): Promise<PartnerRiskView> {
        await this.assertVisible(ctx, partnerId);
        await this.recalculateSystem(ctx, partnerId);
        return this.viewOf(ctx, partnerId);
    }

    // A calculated level never lowers the effective one; without threshold rows nothing changes.
    async recalculateSystem(ctx: RequestContext, partnerId: number): Promise<boolean> {
        const figures = await this.figures.read(ctx, partnerId);
        const { changed } = await this.apply(
            ctx,
            partnerId,
            async (state, txCtx) => {
                const calculated = calculateLevel(figures, await this.rules.list(txCtx));
                if (calculated === null) return null;
                return {
                    next: planRecalculation(state, calculated),
                    kind: 'calculated',
                    reason: null,
                    until: null,
                };
            },
            'calculation',
        );
        return changed;
    }

    async recalculateAll(ctx: RequestContext): Promise<number> {
        let changed = 0;
        let after = 0;
        for (;;) {
            const page = await ctxQueryBounded<{ id: number }>(
                this.connection,
                ctx,
                `SELECT "id" FROM "partner" WHERE "status" = 'active' AND "creditLimitAmount" IS NOT NULL AND "id" > $1 ORDER BY "id"`,
                [after],
                EXPIRY_PAGE,
            );
            if (page.length === 0) return changed;
            after = page[page.length - 1].id;
            for (const { id } of page) if (await this.recalculateSystem(ctx, id)) changed += 1;
        }
    }

    // Idempotent: a finished raise has no expert level left, so a second run changes nothing.
    async expireDue(ctx: RequestContext, now: Date = new Date()): Promise<number> {
        const today = todayIso(now);
        let expired = 0;
        let after = 0;
        for (;;) {
            const due = await ctxQueryBounded<{ partnerId: number }>(
                this.connection,
                ctx,
                `SELECT "partnerId" FROM "partner_risk_state" WHERE "expertUntil" < $1::date AND "partnerId" > $2 ORDER BY "partnerId"`,
                [today, after],
                EXPIRY_PAGE,
            );
            if (due.length === 0) return expired;
            after = due[due.length - 1].partnerId;
            for (const { partnerId } of due) {
                const { changed } = await this.apply(
                    ctx,
                    partnerId,
                    state => {
                        const next = planExpiry(state, today);
                        return Promise.resolve(
                            next && { next, kind: 'expiry', reason: null, until: null },
                        );
                    },
                    'schedule',
                );
                if (changed) expired += 1;
            }
        }
    }

    private async change(
        ctx: RequestContext,
        partnerId: number,
        decide: Decide,
    ): Promise<PartnerRiskView> {
        await this.assertVisible(ctx, partnerId);
        await this.apply(ctx, partnerId, decide);
        return this.viewOf(ctx, partnerId);
    }

    private async apply(
        ctx: RequestContext,
        partnerId: number,
        decide: Decide,
        forcedSource?: string,
    ): Promise<{ changed: boolean }> {
        const actor = forcedSource ? null : await this.scopes.currentAdministratorId(ctx);
        const changed = await withAggregateLock(
            this.connection,
            ctx,
            partnerRiskLockKey(partnerId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, PartnerRiskState);
                const row = await repo.findOne({ where: { partnerId } });
                const state = asValues(row);
                const decision = await decide(state, txCtx);
                if (!decision) return false;
                const { next } = decision;
                if (
                    next.effectiveLevel === state.effectiveLevel &&
                    next.calculatedLevel === state.calculatedLevel &&
                    next.expertLevel === state.expertLevel &&
                    next.expertUntil === state.expertUntil &&
                    next.expertSetBy === state.expertSetBy
                ) {
                    return false;
                }
                if (row) await repo.update({ id: row.id }, next);
                else await repo.save(new PartnerRiskState({ partnerId, ...next }));
                await this.connection.getRepository(txCtx, PartnerRiskEvent).save(
                    new PartnerRiskEvent({
                        partnerId,
                        kind: decision.kind,
                        source: forcedSource ?? this.sourceOf(ctx),
                        fromLevel: state.effectiveLevel,
                        toLevel: next.effectiveLevel,
                        until: decision.until,
                        reason: decision.reason,
                        actorAdministratorId: actor,
                    }),
                );
                return true;
            },
        );
        return { changed };
    }

    private async viewOf(ctx: RequestContext, partnerId: number): Promise<PartnerRiskView> {
        const row = await this.connection
            .getRepository(ctx, PartnerRiskState)
            .findOne({ where: { partnerId } });
        const events = await this.connection.getRepository(ctx, PartnerRiskEvent).find({
            where: { partnerId },
            order: { id: 'DESC' },
            take: EVENT_TAKE,
        });
        return { partnerId, ...asValues(row), events };
    }

    private isSecurity(ctx: RequestContext): boolean {
        return ctx.userHasPermissions([CustomPermission.PartnerSecurityLevel.Permission]);
    }

    private sourceOf(ctx: RequestContext): ExpertSetBy {
        return this.isSecurity(ctx) ? 'security' : 'manager';
    }

    private reasonOf(reason: string): string {
        const text = reason.trim();
        if (!text) throw new PartnerRefusalError('reasonRequired');
        if (text.length > MAX_REASON) throw new PartnerRefusalError('lifecycleTextTooLong');
        return text;
    }

    private async assertVisible(ctx: RequestContext, partnerId: number): Promise<void> {
        if (!(await this.partners.get(ctx, partnerId))) {
            throw new PartnerRefusalError('riskPartnerUnknown');
        }
    }
}
