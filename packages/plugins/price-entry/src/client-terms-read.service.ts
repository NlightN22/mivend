import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, ctxQuery } from 'shared';

export const CLIENT_TERMS_MAX_TAKE = 50;

export interface CustomerTermRow {
    uuid: string;
    number: string;
    title: string | null;
    status: 'active' | 'upcoming' | 'ended';
    percent: number;
    productGroupName: string | null;
    validFrom: Date;
    validTo: Date;
}

export const OWN_COUNTERPARTY = `e."counterpartyIds" IS NOT NULL AND CAST(e."counterpartyIds" AS jsonb) @> jsonb_build_array(CAST($1 AS text))`;
export const SHOWN = `e."publishedToClient" AND e."status" = 'materialized'`;

// Only the caller's own counterparty: a term named for a neighbour counterparty, a group mate or the whole company is not shown.
@Injectable()
export class ClientTermsReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    async counterpartyOf(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const [row] = await ctxQuery<Array<{ id: string | null }>>(
            this.connection,
            ctx,
            `SELECT cu."customFieldsCounterpartyid"::text AS id FROM customer cu
              WHERE cu."userId" = $1 AND cu."deletedAt" IS NULL LIMIT 1`,
            [ctx.activeUserId],
        );
        return row?.id || null;
    }

    async list(
        ctx: RequestContext,
        options: { take?: number | null; skip?: number | null } = {},
    ): Promise<{ items: CustomerTermRow[]; totalItems: number }> {
        const counterparty = await this.counterpartyOf(ctx);
        if (!counterparty) return { items: [], totalItems: 0 };
        const take = Math.min(
            Math.max(options.take ?? CLIENT_TERMS_MAX_TAKE, 0),
            CLIENT_TERMS_MAX_TAKE,
        );
        const [count] = await ctxQuery<Array<{ total: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS total FROM discount_registry_entry e WHERE ${SHOWN} AND ${OWN_COUNTERPARTY}`,
            [counterparty],
        );
        if (take === 0) return { items: [], totalItems: count?.total ?? 0 };
        const items = await ctxQuery<CustomerTermRow[]>(
            this.connection,
            ctx,
            `SELECT e."uuid", e."number", e."title", e."percent", e."validFrom", e."validTo",
                    CASE WHEN e."validFrom" > LOCALTIMESTAMP THEN 'upcoming'
                         WHEN e."validTo" < LOCALTIMESTAMP THEN 'ended' ELSE 'active' END AS "status",
                    (SELECT t."name" FROM facet_value fv
                       JOIN facet f ON f."id" = fv."facetId"
                       JOIN facet_value_translation t ON t."baseId" = fv."id"
                      WHERE fv."code" = e."facetValueCode" AND f."code" = e."facetCode"
                      ORDER BY (t."languageCode" = $4) DESC, t."id" LIMIT 1) AS "productGroupName"
               FROM discount_registry_entry e
              WHERE ${SHOWN} AND ${OWN_COUNTERPARTY}
              ORDER BY CASE WHEN e."validTo" < LOCALTIMESTAMP THEN 2 WHEN e."validFrom" > LOCALTIMESTAMP THEN 1 ELSE 0 END,
                       e."validTo", e."id"
              LIMIT $2 OFFSET $3`,
            [counterparty, take, clampSkip(options.skip ?? undefined), ctx.languageCode],
        );
        return { items, totalItems: count?.total ?? 0 };
    }
}
