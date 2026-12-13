import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { GraphQLError } from 'graphql';
import { ctxQueryBounded, QueryTooLargeError } from 'shared';

import { derivedMembershipSql } from '../partner-territory/derived-membership-sql';

export const MAX_RANGE_CHANGES = 500;
export const MAX_MOVED_PAIRS = 100_000;
export const TOO_MANY_RANGE_CHANGES = 'TOO_MANY_RANGE_CHANGES';

// More pending changes than one card can list: an explicit refusal, translated by the client, never a partial list.
export class TooManyRangeChangesError extends GraphQLError {
    constructor() {
        super('Too many product range changes to list', {
            extensions: { code: TOO_MANY_RANGE_CHANGES, ceiling: MAX_RANGE_CHANGES },
        });
    }
}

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

    // Changes recorded after `since`, effective by the period end, that still hold pairs of the primary territory's members, minus the acknowledged ones.
    async summaries(
        ctx: RequestContext,
        primaryTerritoryId: number,
        since: Date,
        periodEnd: string,
        acknowledged: readonly string[],
    ): Promise<RangeChangeSummary[]> {
        try {
            return await this.readSummaries(
                ctx,
                primaryTerritoryId,
                since,
                periodEnd,
                acknowledged,
            );
        } catch (error) {
            if (error instanceof QueryTooLargeError) throw new TooManyRangeChangesError();
            throw error;
        }
    }

    private readSummaries(
        ctx: RequestContext,
        primaryTerritoryId: number,
        since: Date,
        periodEnd: string,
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
              AND x."counterpartyId" = ANY(ch."counterpartyIds") AND x."productId" = ANY(ch."productIds")
              AND (x."validTo" IS NULL OR x."validTo" > ch."effectiveFrom")
             JOIN (${derivedMembershipSql()}) m ON m."territoryId" = p."id" AND m."counterpartyId" = x."counterpartyId"
              AND daterange(m."validFrom", m."validTo") && daterange(x."validFrom", x."validTo")
             WHERE ch."createdAt" > $2 AND ch."uuid" <> ALL($3::uuid[]) AND ch."effectiveFrom" <= $4::date
             GROUP BY ch."id", t."name"
             ORDER BY ch."createdAt", ch."id"`,
            [primaryTerritoryId, since, [...acknowledged], periodEnd],
            MAX_RANGE_CHANGES,
        );
    }

    // The distinct (customer, product) pairs of the given changes that sit with members of the primary territory.
    movedPairs(
        ctx: RequestContext,
        primaryTerritoryId: number,
        periodEnd: string,
        changeUuids: readonly string[],
    ): Promise<MovedPair[]> {
        if (changeUuids.length === 0) return Promise.resolve([]);
        return ctxQueryBounded<MovedPair>(
            this.connection,
            ctx,
            `SELECT DISTINCT c."erpId" AS "customerErpId", pr."customFieldsExternalid" AS "productErpId"
             FROM territory_range_change ch
             JOIN territory_counterparty_product x ON x."territoryId" = ch."territoryId"
              AND x."counterpartyId" = ANY(ch."counterpartyIds") AND x."productId" = ANY(ch."productIds")
              AND (x."validTo" IS NULL OR x."validTo" > ch."effectiveFrom")
             JOIN (${derivedMembershipSql()}) m ON m."territoryId" = $1 AND m."counterpartyId" = x."counterpartyId"
              AND daterange(m."validFrom", m."validTo") && daterange(x."validFrom", x."validTo")
             JOIN counterparty c ON c."id" = x."counterpartyId"
             JOIN product pr ON pr."id" = x."productId"
             WHERE ch."uuid" = ANY($2::uuid[]) AND ch."territoryId" <> $1 AND ch."effectiveFrom" <= $3::date
               AND pr."customFieldsExternalid" IS NOT NULL AND pr."customFieldsExternalid" <> ''`,
            [primaryTerritoryId, [...changeUuids], periodEnd],
            MAX_MOVED_PAIRS,
        );
    }
}
