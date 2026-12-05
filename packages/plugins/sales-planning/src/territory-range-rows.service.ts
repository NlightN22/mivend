import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import { mergeWindows, type DayWindow, type Membership } from './membership-days';
import type { FrozenRangeRow, SplitMode } from './territory-range-split';

export const MAX_RANGE_ROWS = 100_000;

export interface TerritoryRanges {
    mode: SplitMode;
    rows: FrozenRangeRow[];
    // Primary plans: each customer's actual member days inside the period; null or absent counts the whole period.
    membership?: Membership | null;
}

// The product ranges of a territory plan's customers, as the version froze them, and their member days as history has them.
@Injectable()
export class TerritoryRangeRowsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null without customers or territory; no rows means no product range inside the period.
    async rangesFor(
        ctx: RequestContext,
        versionId: number,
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
             FROM "sales_plan_version_range"
             WHERE "versionId" = $1 AND "customerErpId" = ANY($2::text[])
               AND "validFrom" <= $4::date AND ("validTo" IS NULL OR "validTo" > $3::date)`,
            [versionId, customerErpIds, period.from, period.to],
            MAX_RANGE_ROWS,
        );
        const membership =
            mode === 'primary'
                ? await this.memberDays(ctx, territoryId, customerErpIds, period)
                : null;
        return { mode, rows, membership };
    }

    private async memberDays(
        ctx: RequestContext,
        territoryId: number,
        customerErpIds: readonly string[],
        period: { from: string; to: string },
    ): Promise<Membership> {
        const records = await ctxQueryBounded<DayWindow & { erpId: string }>(
            this.connection,
            ctx,
            `SELECT c."erpId", m."validFrom"::text AS "from", m."validTo"::text AS "to"
             FROM "territory_member" m JOIN "counterparty" c ON c."id" = m."counterpartyId"
             WHERE m."territoryId" = $1 AND c."erpId" = ANY($2::text[])
               AND m."validFrom" <= $4::date AND (m."validTo" IS NULL OR m."validTo" > $3::date)`,
            [territoryId, customerErpIds, period.from, period.to],
            MAX_RANGE_ROWS,
        );
        const byCustomer = new Map<string, DayWindow[]>();
        for (const { erpId, from, to } of records) {
            byCustomer.set(erpId, [...(byCustomer.get(erpId) ?? []), { from, to }]);
        }
        return new Map(customerErpIds.map(id => [id, mergeWindows(byCustomer.get(id) ?? [])]));
    }
}
