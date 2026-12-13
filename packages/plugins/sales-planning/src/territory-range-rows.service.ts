import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import {
    claimedDays,
    type ChannelRecord,
    type DayWindow,
    type Membership,
} from './membership-days';
import { PartnerLinksService } from './partner-links.service';
import { unitMembership } from './partner-unit';
import { LIVE_UNIT_RANGES } from './plan-range-freeze.service';
import type { FrozenRangeRow, SplitMode } from './territory-range-split';

export const MAX_RANGE_ROWS = 100_000;

export interface TerritoryRanges {
    mode: SplitMode;
    // Cut to the days each counterparty is linked to its partner; the key of a row is the unit.
    rows: FrozenRangeRow[];
    // The days each unit counts: linked to the partner and, for primary plans, held by the plan's territory.
    membership: Membership;
}

// What a territory plan's fact is cut by: product ranges and member days as history has them, never the frozen dates,
// so a change made today moves the days from the former holder to the new one without a gap or a double count.
@Injectable()
export class TerritoryRangeRowsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PartnerLinksService,
    ) {}

    // Null without partners or territory; no rows means no product range inside the period.
    async rangesFor(
        ctx: RequestContext,
        territoryId: number,
        partnerUuids: readonly string[],
        period: { from: string; to: string },
    ): Promise<TerritoryRanges | null> {
        if (partnerUuids.length === 0) return null;
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: territoryId });
        if (!territory) return null;
        const mode: SplitMode = territory.type === 'product' ? 'product' : 'primary';
        const rows = await ctxQueryBounded<FrozenRangeRow>(
            this.connection,
            ctx,
            `SELECT "unit", "productErpId", "productTerritoryId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
             FROM (${LIVE_UNIT_RANGES}) l`,
            [territoryId, [...partnerUuids], period.from, period.to],
            MAX_RANGE_ROWS,
        );
        const links = await this.links.links(ctx, partnerUuids, period);
        const held =
            mode === 'primary' ? await this.heldDays(ctx, territory, partnerUuids, period) : null;
        return { mode, rows, membership: unitMembership(links, held) };
    }

    private async heldDays(
        ctx: RequestContext,
        territory: Territory,
        partnerUuids: readonly string[],
        period: { from: string; to: string },
    ): Promise<Map<string, DayWindow[]>> {
        const records = await ctxQueryBounded<ChannelRecord & { partnerUuid: string }>(
            this.connection,
            ctx,
            `SELECT p."uuid"::text AS "partnerUuid", m."validFrom"::text AS "from", m."validTo"::text AS "to",
                    m."territoryId" = $1 AS "own"
             FROM "partner_territory_member" m JOIN "partner" p ON p."id" = m."partnerId"
             WHERE m."channelId" = $5 AND m."kind" = 'primary' AND p."uuid" = ANY($2::uuid[])
               AND m."validFrom" <= $4::date AND (m."validTo" IS NULL OR m."validTo" > $3::date)`,
            [territory.id, [...partnerUuids], period.from, period.to, territory.channelId],
            MAX_RANGE_ROWS,
        );
        const byPartner = new Map<string, ChannelRecord[]>();
        for (const { partnerUuid, ...record } of records) {
            byPartner.set(partnerUuid, [...(byPartner.get(partnerUuid) ?? []), record]);
        }
        return new Map(
            partnerUuids.map(id => [id, claimedDays(byPartner.get(id) ?? [], period.from)]),
        );
    }
}
