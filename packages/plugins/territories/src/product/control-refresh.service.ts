import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, rulesFrom, withAggregateLock } from 'shared';

import { todayIso } from '../date-rules';
import type { ControlRefreshStatus } from '../entities/territory-product-control-refresh.entity';
import { TerritoryProductControlRule } from '../entities/territory-product-control-rule.entity';
import { channelLockKey } from '../territory-member.service';
import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import { reconcileRange } from './product-range-reconcile';
import { ProductRangeService } from './product-range.service';
import { CONTROL_RANGE } from './product-rule-sql';

const CHANNEL_CEILING = 1_000;

// Active channels with a current or future rule, and those whose last failure still has to be cleared.
const CHANNELS_SQL = `SELECT c.id FROM sales_channel c WHERE c.active = true AND (
        EXISTS (SELECT 1 FROM territory_product_control_rule r
            WHERE r."channelId" = c.id AND (r."validTo" IS NULL OR r."validTo" > $1::date))
        OR EXISTS (SELECT 1 FROM territory_product_control_refresh f
            WHERE f."channelId" = c.id AND f.status <> 'ok'))`;

export interface ControlRefreshStateDto {
    channelId: string;
    channelName: string;
    status: ControlRefreshStatus;
    checkedAt: Date;
    changedAt: Date | null;
    changedProducts: number;
}

export interface ControlRefreshResult {
    status: ControlRefreshStatus;
    changedProducts: number;
}

// Brings the controlled ranges up to the rules from today on, so an ERP reclassification reaches the monitoring list.
@Injectable()
export class ControlRefreshService {
    private readonly logger = new Logger('TerritoryControlRanges');

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly ranges: ProductRangeService,
    ) {}

    async runAll(ctx: RequestContext): Promise<{ changedProducts: number; overLimit: number }> {
        const channels = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `${CHANNELS_SQL} ORDER BY c.id`,
            [todayIso()],
            CHANNEL_CEILING,
        );
        const total = { changedProducts: 0, overLimit: 0 };
        const failed: number[] = [];
        for (const { id } of channels) {
            try {
                const one = await this.refresh(ctx, id);
                total.changedProducts += one.changedProducts;
                if (one.status === 'over_limit') total.overLimit += 1;
            } catch (error) {
                this.logger.error(
                    `Control range rebuild failed for channel ${id}: ${String(error)}`,
                );
                failed.push(id);
                await this.record(ctx, id, 'failed', 0);
            }
        }
        if (failed.length > 0)
            throw new Error(`Control range rebuild failed for channels ${failed.join(', ')}`);
        return total;
    }

    // Never backdated: the periods before today stay. Over the products limit the saved range is kept.
    refresh(ctx: RequestContext, channelId: number): Promise<ControlRefreshResult> {
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            const day = todayIso();
            const repo = this.connection.getRepository(txCtx, TerritoryProductControlRule);
            const rules = await rulesFrom(repo, 'channelId', channelId, day);
            const products = await this.ranges.countProducts(
                txCtx,
                channelId,
                rules,
                day,
                CONTROL_RANGE,
            );
            if (products > MAX_EFFECTIVE_PRODUCTS) {
                await this.record(txCtx, channelId, 'over_limit', 0);
                return { status: 'over_limit', changedProducts: 0 };
            }
            const changedProducts = await reconcileRange(
                this.connection,
                txCtx,
                channelId,
                rules,
                day,
                CONTROL_RANGE,
            );
            await this.record(txCtx, channelId, 'ok', changedProducts);
            return { status: 'ok', changedProducts };
        });
    }

    // A rule save rebuilt the range within the limits, so an earlier failure no longer applies.
    async clearFailure(ctx: RequestContext, channelId: number): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE territory_product_control_refresh SET status = 'ok' WHERE "channelId" = $1`,
            [channelId],
        );
    }

    states(ctx: RequestContext): Promise<ControlRefreshStateDto[]> {
        return ctxQueryBounded<ControlRefreshStateDto>(
            this.connection,
            ctx,
            `SELECT sc.id::text AS "channelId", sc.name AS "channelName", s.status,
                    s."checkedAt", s."changedAt", s."changedProducts"
             FROM territory_product_control_refresh s
             JOIN sales_channel sc ON sc.id = s."channelId"
             WHERE s."channelId" IN (${CHANNELS_SQL})
             ORDER BY sc.name, sc.id`,
            [todayIso()],
            CHANNEL_CEILING,
        );
    }

    private async record(
        ctx: RequestContext,
        channelId: number,
        status: ControlRefreshStatus,
        changedProducts: number,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO territory_product_control_refresh AS s
                ("channelId", status, "checkedAt", "changedAt", "changedProducts")
             VALUES ($1, $2, now(), CASE WHEN $3::int > 0 THEN now() END, $3::int)
             ON CONFLICT ("channelId") DO UPDATE SET status = EXCLUDED.status, "checkedAt" = EXCLUDED."checkedAt",
                "changedAt" = COALESCE(EXCLUDED."changedAt", s."changedAt"),
                "changedProducts" = CASE WHEN $3::int > 0 THEN $3::int ELSE s."changedProducts" END`,
            [channelId, status, changedProducts],
        );
    }
}
