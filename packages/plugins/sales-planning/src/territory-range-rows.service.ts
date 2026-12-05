import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import { claimedDays, type ChannelRecord, type Membership } from './membership-days';
import { LIVE_RANGES } from './plan-range-freeze.service';
import type { FrozenRangeRow, SplitMode } from './territory-range-split';

export const MAX_RANGE_ROWS = 100_000;

export interface TerritoryRanges {
    mode: SplitMode;
    rows: FrozenRangeRow[];
    // Primary plans: the days each customer counts for the territory; null or absent counts the whole period.
    membership?: Membership | null;
}

// What a territory plan's fact is cut by: product ranges and member days as history has them, never the frozen dates,
// so a change made today moves the days from the former holder to the new one without a gap or a double count.
@Injectable()
export class TerritoryRangeRowsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null without customers or territory; no rows means no product range inside the period.
    async rangesFor(
        ctx: RequestContext,
        territoryId: number,
        customerErpIds: readonly string[],
        period: { from: string; to: string },
    ): Promise<TerritoryRanges | null> {
        if (customerErpIds.length === 0) return null;
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: territoryId });
        if (!territory) return null;
        const mode: SplitMode = territory.type === 'product' ? 'product' : 'primary';
        const rows = await ctxQueryBounded<FrozenRangeRow>(
            this.connection,
            ctx,
            `SELECT "customerErpId", "productErpId", "productTerritoryId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
             FROM (${LIVE_RANGES}) l`,
            [territoryId, [...customerErpIds], period.from, period.to],
            MAX_RANGE_ROWS,
        );
        const membership =
            mode === 'primary'
                ? await this.memberDays(ctx, territory, customerErpIds, period)
                : null;
        return { mode, rows, membership };
    }

    private async memberDays(
        ctx: RequestContext,
        territory: Territory,
        customerErpIds: readonly string[],
        period: { from: string; to: string },
    ): Promise<Membership> {
        const records = await ctxQueryBounded<ChannelRecord & { erpId: string }>(
            this.connection,
            ctx,
            `SELECT c."erpId", m."validFrom"::text AS "from", m."validTo"::text AS "to",
                    m."territoryId" = $1 AS "own"
             FROM "territory_member" m JOIN "counterparty" c ON c."id" = m."counterpartyId"
             WHERE m."channelId" = $5 AND m."kind" = 'primary' AND c."erpId" = ANY($2::text[])
               AND m."validFrom" <= $4::date AND (m."validTo" IS NULL OR m."validTo" > $3::date)
               AND (m."validTo" IS NULL OR m."validTo" > m."validFrom")`,
            [territory.id, customerErpIds, period.from, period.to, territory.channelId],
            MAX_RANGE_ROWS,
        );
        const byCustomer = new Map<string, ChannelRecord[]>();
        for (const { erpId, ...record } of records) {
            byCustomer.set(erpId, [...(byCustomer.get(erpId) ?? []), record]);
        }
        return new Map(
            customerErpIds.map(id => [id, claimedDays(byCustomer.get(id) ?? [], period.from)]),
        );
    }
}
