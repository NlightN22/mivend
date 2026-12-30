import { Injectable } from '@nestjs/common';
import type { LadderScale } from '@mivend/plugin-rebate';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, ctxQuery, ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { outsideScope } from './document-scope-lookup';
import { DocumentScopePort } from './document-scope.port';

export const CLIENT_TERMS_MAX_TAKE = 50;

export type CustomerTermKind = 'special-terms' | 'marketing';

export interface CustomerTermRow {
    uuid: string;
    kind: CustomerTermKind;
    number: string;
    title: string | null;
    status: 'active' | 'upcoming' | 'ended' | 'stopped';
    stoppedAt: Date | null;
    percent: number | null;
    benefitType: string;
    fixedPrice: number | null;
    currencyCode: string | null;
    productGroupName: string | null;
    // The threshold steps of a ladder activity; null for every other term.
    ladder: LadderScale | null;
    validFrom: Date;
    validTo: Date;
}

export const OWN_COUNTERPARTY = `e."counterpartyIds" IS NOT NULL AND CAST(e."counterpartyIds" AS jsonb) @> jsonb_build_array(CAST($1 AS text))`;
export const COMMERCIAL_TERMS_KINDS = ['special-terms', 'marketing', 'all'] as const;
export const SHOWN = `e."publishedToClient" AND e."status" = 'materialized' AND e."benefitType" <> 'markup' AND e."frozenAt" IS NULL`;

// A marketing activity keeps its own published flag; its registry row is never listed as special terms, and an all-customers activity shows only to its own price type (none known: hidden).
const TERMS_CTE = `terms AS (
    SELECT e."uuid", 'special-terms' AS "kind", e."number", e."title", e."percent", e."validFrom", e."validTo", e."stoppedAt", e."facetCode", e."facetValueCode", e."benefitType", e."fixedPrice", e."currencyCode", e."grantRequestId",
           CASE WHEN e."ladder" IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('type', 'volume-threshold') || e."ladder") END AS "mechanics"
      FROM discount_registry_entry e
     WHERE ${SHOWN} AND ${OWN_COUNTERPARTY}
       AND NOT EXISTS (SELECT 1 FROM marketing_activity_mechanic l WHERE l."registryEntryId" = e."id")
    UNION ALL
    SELECT m."uuid", 'marketing', m."number", m."title", e."percent", m."periodFrom", m."periodTo", e."stoppedAt", e."facetCode", e."facetValueCode", e."benefitType", e."fixedPrice", e."currencyCode", e."grantRequestId", m."mechanics"
      FROM marketing_activity m
      JOIN discount_registry_entry e ON e."id" = m."registryEntryId"
     WHERE m."publishedToClient" AND e."status" = 'materialized' AND e."frozenAt" IS NULL
       AND ((m."scope" = 'all' AND e."priceTypeCode" = $3) OR (${OWN_COUNTERPARTY}))
)`;

// Only the caller's own counterparty: a term named for a neighbour counterparty, a group mate or the whole company is not shown.
@Injectable()
export class ClientTermsReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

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

    // Request ids whose applicability scope leaves the caller out; their terms are not listed.
    private async hidden(
        ctx: RequestContext,
        counterparty: string,
        priceTypeCode: string | null,
    ): Promise<string[]> {
        if (!this.scopes.active) return [];
        const requests = await ctxQueryBounded<{ id: string; uuid: string }>(
            this.connection,
            ctx,
            `WITH ${TERMS_CTE}
             SELECT DISTINCT r."id"::text AS id, r."uuid"::text AS uuid
               FROM terms t JOIN discount_grant_request r ON r."id"::text = t."grantRequestId"
              WHERE $2::text IS NOT NULL`,
            [counterparty, 'all', priceTypeCode],
            KEYSET_CEILING,
        );
        const outside = await outsideScope(
            this.scopes,
            ctx,
            requests.map(r => r.uuid),
            counterparty,
        );
        return requests.filter(r => outside.has(r.uuid)).map(r => r.id);
    }

    async list(
        ctx: RequestContext,
        options: { take?: number | null; skip?: number | null; kind?: string | null } = {},
        priceTypeCode: string | null = null,
    ): Promise<{ items: CustomerTermRow[]; totalItems: number }> {
        const counterparty = await this.counterpartyOf(ctx);
        if (!counterparty) return { items: [], totalItems: 0 };
        const kind = (COMMERCIAL_TERMS_KINDS as readonly string[]).includes(options.kind ?? '')
            ? (options.kind as string)
            : 'all';
        const take = Math.min(
            Math.max(options.take ?? CLIENT_TERMS_MAX_TAKE, 0),
            CLIENT_TERMS_MAX_TAKE,
        );
        const hidden = await this.hidden(ctx, counterparty, priceTypeCode);
        const [count] = await ctxQuery<Array<{ total: number }>>(
            this.connection,
            ctx,
            `WITH ${TERMS_CTE} SELECT count(*)::int AS total FROM terms
              WHERE ($2 = 'all' OR "kind" = $2)
                AND ("grantRequestId" IS NULL OR NOT "grantRequestId" = ANY($4::text[])) LIMIT 1`,
            [counterparty, kind, priceTypeCode, hidden],
        );
        if (take === 0) return { items: [], totalItems: count?.total ?? 0 };
        const items = await ctxQuery<CustomerTermRow[]>(
            this.connection,
            ctx,
            `WITH ${TERMS_CTE}
             SELECT t."uuid", t."kind", t."number", t."title", t."percent", t."benefitType", t."fixedPrice", t."currencyCode", t."validFrom", t."validTo", t."stoppedAt", t."mechanics"->0 AS "ladder",
                    CASE WHEN t."stoppedAt" IS NOT NULL THEN 'stopped'
                         WHEN t."validFrom" > LOCALTIMESTAMP THEN 'upcoming'
                         WHEN t."validTo" < LOCALTIMESTAMP THEN 'ended' ELSE 'active' END AS "status",
                    (SELECT tr."name" FROM facet_value fv
                       JOIN facet f ON f."id" = fv."facetId"
                       JOIN facet_value_translation tr ON tr."baseId" = fv."id"
                      WHERE fv."code" = t."facetValueCode" AND f."code" = t."facetCode"
                      ORDER BY (tr."languageCode" = $6) DESC, tr."id" LIMIT 1) AS "productGroupName"
               FROM terms t
              WHERE ($2 = 'all' OR t."kind" = $2)
                AND (t."grantRequestId" IS NULL OR NOT t."grantRequestId" = ANY($7::text[]))
              ORDER BY CASE WHEN t."stoppedAt" IS NOT NULL OR t."validTo" < LOCALTIMESTAMP THEN 2 WHEN t."validFrom" > LOCALTIMESTAMP THEN 1 ELSE 0 END,
                       t."validTo", t."number"
              LIMIT $4 OFFSET $5`,
            [
                counterparty,
                kind,
                priceTypeCode,
                take,
                clampSkip(options.skip ?? undefined),
                ctx.languageCode,
                hidden,
            ],
        );
        return { items, totalItems: count?.total ?? 0 };
    }
}
