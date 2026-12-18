import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, effectiveRangeCte, SqlParams, NAME_SQL, rulesFrom } from 'shared';
import type { ProductRuleRow, StoredRule } from 'shared';

import { TerritoryProductRule } from '../entities/territory-product-rule.entity';
import { derivedMembershipSql } from 'shared';
import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import { ProductRuleRowsService } from './product-rule-rows.service';
import type { ProductPeriods } from './product-transfer-periods';
import {
    MAX_SHOWN_PRODUCTS,
    PREVIEW_FALLBACK_CUSTOMERS,
    type TransferCustomers,
    type TransferProduct,
} from './product-transfer-types';

const SET_CEILING = MAX_EFFECTIVE_PRODUCTS + 1;

// Merged periods per product from the day on; $1 the day, $2 a territory, optionally the products $4 of territory $3.
const storedSql = (withMoved: boolean): string =>
    `SELECT "productId", range_agg(daterange(GREATEST("validFrom", $1::date), "validTo"))::text AS periods
     FROM territory_product_range
     WHERE ("validTo" IS NULL OR "validTo" > $1::date) AND ("territoryId" = $2${
         withMoved ? ' OR ("territoryId" = $3 AND "productId" = ANY($4::int[]))' : ''
     }) GROUP BY "productId"`;

const CURRENT = (alias: string, day: string): string =>
    `${alias}."validFrom" <= ${day}::date AND (${alias}."validTo" IS NULL OR ${alias}."validTo" > ${day}::date)`;

// The bounded reads of a product transfer: rules, product sets from the day on and the customers of both sides.
@Injectable()
export class ProductTransferSqlService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly ruleRows: ProductRuleRowsService,
    ) {}

    async rules(ctx: RequestContext, territoryId: number, day: string): Promise<StoredRule[]> {
        const repo = this.connection.getRepository(ctx, TerritoryProductRule);
        const stored = (await rulesFrom(repo, 'territoryId', territoryId, day)).map(row => ({
            id: Number(row.id),
            exclude: row.exclude,
            validFrom: row.validFrom,
            validTo: row.validTo,
            filter: row.filter,
            productScopeUuid: row.productScopeUuid,
            scopeVersion: row.scopeVersion,
        }));
        return this.ruleRows.expand(ctx, stored);
    }

    stored(ctx: RequestContext, territoryId: number, day: string): Promise<ProductPeriods> {
        return this.periods(ctx, storedSql(false), [day, territoryId]);
    }

    // What the target should hold after the move: its own periods and the moved ones of the source.
    expected(
        ctx: RequestContext,
        targetId: number,
        sourceId: number,
        moved: ReadonlySet<number>,
        day: string,
    ): Promise<ProductPeriods> {
        return this.periods(ctx, storedSql(true), [day, targetId, sourceId, [...moved]]);
    }

    // The products of the stored source range that the selection matches.
    async selected(
        ctx: RequestContext,
        sourceId: number,
        selection: readonly ProductRuleRow[],
        day: string,
    ): Promise<Set<number>> {
        const params = new SqlParams();
        const source = params.add(sourceId);
        const dayRef = params.add(day);
        return this.ids(
            ctx,
            `WITH ${effectiveRangeCte(selection, day, params)}
             SELECT DISTINCT r."productId" FROM territory_product_range r
             JOIN eff_range e ON e."productId" = r."productId"
             WHERE r."territoryId" = ${source} AND (r."validTo" IS NULL OR r."validTo" > ${dayRef}::date)`,
            params.values,
        );
    }

    // The periods the rules give from the day on, capped at the limit plus one products.
    effective(
        ctx: RequestContext,
        rules: readonly ProductRuleRow[],
        day: string,
    ): Promise<ProductPeriods> {
        const params = new SqlParams();
        return this.periods(
            ctx,
            `WITH ${effectiveRangeCte(rules, day, params)}
             SELECT * FROM (SELECT "productId", range_agg(daterange("validFrom", "validTo"))::text AS periods
                FROM eff_range GROUP BY "productId" LIMIT ${SET_CEILING}) q`,
            params.values,
        );
    }

    products(ctx: RequestContext, ids: readonly number[]): Promise<TransferProduct[]> {
        return ctxQueryBounded<TransferProduct>(
            this.connection,
            ctx,
            `SELECT * FROM (SELECT p.id AS "productId", p."customFieldsExternalid" AS "erpId",
                    COALESCE(${NAME_SQL}, p."customFieldsExternalid", p.id::text) AS name
             FROM product p WHERE p.id = ANY($1::int[]) ORDER BY name, p.id LIMIT ${MAX_SHOWN_PRODUCTS}) q`,
            [[...ids]],
            MAX_SHOWN_PRODUCTS,
        );
    }

    async customers(
        ctx: RequestContext,
        sourceId: number,
        targetId: number,
        day: string,
    ): Promise<TransferCustomers> {
        const sides = `WITH s AS (SELECT DISTINCT m."counterpartyId" AS id FROM (${derivedMembershipSql()}) m
                WHERE m."territoryId" = $1 AND ${CURRENT('m', '$3')}),
            t AS (SELECT DISTINCT m."counterpartyId" AS id FROM (${derivedMembershipSql()}) m
                WHERE m."territoryId" = $2 AND ${CURRENT('m', '$3')}),
            f AS (SELECT s.id, EXISTS (SELECT 1 FROM (${derivedMembershipSql()}) p
                    JOIN territory src ON src.id = $1
                    WHERE p."counterpartyId" = s.id AND p."kind" = 'primary'
                      AND p."channelId" = src."channelId" AND ${CURRENT('p', '$3')}) AS "hasPrimary"
                FROM s WHERE s.id NOT IN (SELECT id FROM t))`;
        const params = [sourceId, targetId, day];
        const [totals] = await ctxQueryBounded<{
            fallback: number;
            without: number;
            moving: number;
            gaining: number;
        }>(
            this.connection,
            ctx,
            `${sides} SELECT (SELECT count(*) FROM f)::int AS fallback,
                (SELECT count(*) FROM f WHERE NOT "hasPrimary")::int AS without,
                (SELECT count(*) FROM s JOIN t USING (id))::int AS moving,
                (SELECT count(*) FROM t WHERE id NOT IN (SELECT id FROM s))::int AS gaining`,
            params,
            1,
        );
        const fallback = await ctxQueryBounded<TransferCustomers['fallback'][number]>(
            this.connection,
            ctx,
            `${sides} SELECT * FROM (SELECT c.id::text AS "counterpartyId", c."erpId",
                COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name, f."hasPrimary"
             FROM f JOIN counterparty c ON c.id = f.id
             ORDER BY f."hasPrimary", name, c.id LIMIT ${PREVIEW_FALLBACK_CUSTOMERS}) q`,
            params,
            PREVIEW_FALLBACK_CUSTOMERS,
        );
        return {
            fallbackCount: totals.fallback,
            fallbackWithoutPrimary: totals.without,
            fallback,
            movingCount: totals.moving,
            gainingCount: totals.gaining,
        };
    }

    private async periods(
        ctx: RequestContext,
        sql: string,
        params: unknown[],
    ): Promise<ProductPeriods> {
        const rows = await ctxQueryBounded<{ productId: number; periods: string }>(
            this.connection,
            ctx,
            sql,
            params,
            SET_CEILING,
        );
        return new Map(rows.map(row => [row.productId, row.periods]));
    }

    private async ids(ctx: RequestContext, sql: string, params: unknown[]): Promise<Set<number>> {
        const rows = await ctxQueryBounded<{ productId: number }>(
            this.connection,
            ctx,
            sql,
            params,
            SET_CEILING,
        );
        return new Set(rows.map(row => row.productId));
    }
}
