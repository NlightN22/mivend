import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

export const MAX_RANGE_CHANGES = 500;
export const MAX_MOVED_PAIRS = 100_000;

export interface RangeChangeSummary {
    uuid: string;
    productTerritoryId: number;
    productTerritoryName: string;
    effectiveFrom: string;
    recordedAt: Date;
    customers: number;
    products: number;
}

export interface MovedPair {
    customerErpId: string;
    productErpId: string;
}

// Which range changes of product territories took pairs away from the members of a primary territory.
@Injectable()
export class TerritoryRangeChangeService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Changes recorded after `since` that still hold pairs of the primary territory's members, minus the acknowledged ones.
    summaries(
        ctx: RequestContext,
        primaryTerritoryId: number,
        since: Date,
        acknowledged: readonly string[],
    ): Promise<RangeChangeSummary[]> {
        return ctxQueryBounded<RangeChangeSummary>(
            this.connection,
            ctx,
            `SELECT ch."uuid", ch."territoryId" AS "productTerritoryId", t."name" AS "productTerritoryName",
                    ch."effectiveFrom"::text AS "effectiveFrom", ch."createdAt" AS "recordedAt",
                    count(DISTINCT x."counterpartyId")::int AS customers, count(DISTINCT x."productId")::int AS products
             FROM territory_range_change ch
             JOIN territory p ON p."id" = $1 AND p."channelId" = ch."channelId" AND ch."territoryId" <> p."id"
             JOIN territory t ON t."id" = ch."territoryId"
             JOIN territory_counterparty_product x ON x."territoryId" = ch."territoryId"
              AND (x."validTo" IS NULL OR x."validTo" > ch."effectiveFrom")
             JOIN territory_member m ON m."territoryId" = p."id" AND m."counterpartyId" = x."counterpartyId"
              AND daterange(m."validFrom", m."validTo") && daterange(x."validFrom", x."validTo")
             WHERE ch."createdAt" > $2 AND ch."uuid" <> ALL($3::uuid[])
             GROUP BY ch."id", t."name"
             ORDER BY ch."createdAt", ch."id"`,
            [primaryTerritoryId, since, [...acknowledged]],
            MAX_RANGE_CHANGES,
        );
    }

    // The distinct (customer, product) pairs of the given changes that sit with members of the primary territory.
    movedPairs(
        ctx: RequestContext,
        primaryTerritoryId: number,
        changeUuids: readonly string[],
    ): Promise<MovedPair[]> {
        if (changeUuids.length === 0) return Promise.resolve([]);
        return ctxQueryBounded<MovedPair>(
            this.connection,
            ctx,
            `SELECT DISTINCT c."erpId" AS "customerErpId", pr."customFieldsExternalid" AS "productErpId"
             FROM territory_range_change ch
             JOIN territory_counterparty_product x ON x."territoryId" = ch."territoryId"
              AND (x."validTo" IS NULL OR x."validTo" > ch."effectiveFrom")
             JOIN territory_member m ON m."territoryId" = $1 AND m."counterpartyId" = x."counterpartyId"
              AND daterange(m."validFrom", m."validTo") && daterange(x."validFrom", x."validTo")
             JOIN counterparty c ON c."id" = x."counterpartyId"
             JOIN product pr ON pr."id" = x."productId"
             WHERE ch."uuid" = ANY($2::uuid[]) AND ch."territoryId" <> $1
               AND pr."customFieldsExternalid" IS NOT NULL AND pr."customFieldsExternalid" <> ''`,
            [primaryTerritoryId, [...changeUuids]],
            MAX_MOVED_PAIRS,
        );
    }
}
