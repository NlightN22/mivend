import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Logger, type RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { RebateFactPort } from './rebate-fact-source';
import { RebateSalesLinesPort, type SalesLine } from './rebate-sales-lines';
import type { RebateScopeOwner } from './rebate-turnover-filter';
import type { RebateVolumeSource } from './rebate-volume';

// Sales quantities are in the stock unit: the own variant weight, else the sales unit weight per stock unit.
const WEIGHTS_SQL = `SELECT "erpId", MIN(kg)::float8 AS "minKg", MAX(kg)::float8 AS "maxKg", bool_or(kg IS NULL) AS missing
    FROM (SELECT p."customFieldsExternalid" AS "erpId",
                 COALESCE(NULLIF(v."customFieldsWeight", 0),
                          NULLIF(v."customFieldsUnitweightkg" / NULLIF(v."customFieldsUnitratiotobase", 0), 0)) AS kg
            FROM product p JOIN product_variant v ON v."productId" = p.id
           WHERE p."customFieldsExternalid" = ANY($1::text[])) w
   GROUP BY "erpId"`;

@Injectable()
export class RebateVolumeService implements RebateVolumeSource, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: RebateSalesLinesPort,
        private readonly facts: RebateFactPort,
    ) {}

    onApplicationBootstrap(): void {
        this.facts.registerVolume(this);
    }

    async volume(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
    ): Promise<number | null> {
        const query = { partnerUuid, currency, from, to };
        const lines = await this.lines.lines(ctx, owner, query);
        return lines ? this.weigh(ctx, lines) : null;
    }

    async weigh(ctx: RequestContext, lines: SalesLine[]): Promise<number | null> {
        const quantities = new Map<string, number>();
        for (const line of lines) {
            if (line.quantity === null) return null;
            const sum = quantities.get(line.productErpId) ?? 0;
            quantities.set(line.productErpId, sum + line.quantity);
        }
        const ids = [...quantities].filter(([, q]) => q !== 0).map(([id]) => id);
        if (ids.length === 0) return 0;
        // One row per product id passed in.
        const rows = await ctxQueryBounded<{
            erpId: string;
            minKg: number | null;
            maxKg: number;
            missing: boolean;
        }>(this.connection, ctx, WEIGHTS_SQL, [ids], ids.length);
        const weights = new Map(rows.map(r => [r.erpId, r]));
        let total = 0;
        const unweighed: string[] = [];
        for (const id of ids) {
            const w = weights.get(id);
            if (!w || w.missing || w.minKg === null || w.minKg !== w.maxKg) unweighed.push(id);
            // Quantities are thousandths, so the product is in grams.
            else total += (quantities.get(id) as number) * w.minKg;
        }
        if (unweighed.length > 0) {
            Logger.warn(
                `Rebate volume is unknown: ${unweighed.length} products without one weight, first ${unweighed.slice(0, 5).join(', ')}`,
                'Rebate',
            );
            return null;
        }
        return Math.round(total) / 1000;
    }
}
