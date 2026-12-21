import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { TradingPointChange } from './entities/trading-point-change.entity';
import { parsePayload } from './trading-point-change';
import { TradingPointService } from './trading-point.service';

const MAX_COMMENT_LENGTH = 500;

export interface TradingPointDecision {
    changeId: number;
    approved: boolean;
    comment?: string | null;
}

// Applies the approvals service's result; there is no decision inside this system.
@Injectable()
export class TradingPointDecisionService {
    constructor(
        private connection: TransactionalConnection,
        private tradingPoints: TradingPointService,
    ) {}

    // Same order as the customer edit path: the point row first, then the change row.
    withChangeLock<T>(
        ctx: RequestContext,
        changeId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return this.connection.withTransaction(ctx, async txCtx => {
            await ctxQuery(
                this.connection,
                txCtx,
                `SELECT p.id FROM trading_point p JOIN trading_point_change ch
                    ON ch."tradingPointId" = p.id::varchar WHERE ch.id = $1 FOR UPDATE OF p`,
                [changeId],
            );
            await ctxQuery(
                this.connection,
                txCtx,
                `SELECT id FROM trading_point_change WHERE id = $1 FOR UPDATE`,
                [changeId],
            );
            return work(txCtx);
        });
    }

    // False when the change is no longer pending (superseded or already decided).
    decide(ctx: RequestContext, decision: TradingPointDecision): Promise<boolean> {
        return this.withChangeLock(ctx, decision.changeId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, TradingPointChange);
            const change = await repo.findOne({ where: { id: String(decision.changeId) } });
            if (!change || change.status !== 'pending') return false;
            if (decision.approved) await this.apply(txCtx, change);
            change.status = decision.approved ? 'accepted' : 'rejected';
            change.comment = decision.comment?.slice(0, MAX_COMMENT_LENGTH) ?? null;
            change.decidedAt = new Date();
            await repo.save(change);
            return true;
        });
    }

    private async apply(ctx: RequestContext, change: TradingPointChange): Promise<void> {
        const p = parsePayload(change);
        await this.tradingPoints.applyApprovedChange(ctx, change.tradingPointId, {
            name: p.name,
            address: p.address,
            latitude: p.latitude,
            longitude: p.longitude,
            workingHours: p.workingHours,
            contacts:
                p.contactName === undefined
                    ? undefined
                    : p.contactName
                      ? [{ name: p.contactName, phone: p.contactPhone ?? null, isPrimary: true }]
                      : [],
        });
        const [row] = await ctxQuery<Array<{ v: number }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(MAX(version), 0) + 1 AS v FROM trading_point_change WHERE "tradingPointId" = $1`,
            [change.tradingPointId],
        );
        change.version = Number(row.v);
    }
}
