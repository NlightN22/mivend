import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, getRawManyBounded } from 'shared';

import { CONTROLLED_GROUPS_SQL } from '../control-closure';
import { todayIso } from '../date-rules';
import { Territory } from '../entities/territory.entity';
import { TerritoryProductViolation } from '../entities/territory-product-violation.entity';
import { visibilityClause } from '../scope-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import type { TerritoryScope } from '../types';
import { violationVisibility } from './violation-query';

export interface ProductCoverageDto {
    productTerritories: number;
    openOverlap: number;
    openLost: number;
    openOverLimit: number;
    openGain: number;
    controlledCounterparties: number;
    activeProducts: number;
    pairs: number;
    pairsWithOneTerritory: number;
    pairsWithoutTerritory: number;
    coverageShare: number | null;
}

interface Counts {
    controlled: number;
    withPrimary: number;
    products: number;
    sliceOnly: number;
}

const NUMBERS = (todayRef: string, teamRef: string): string => `
    WITH cp AS (SELECT DISTINCT c.id AS "counterpartyId", cg."channelId"
        FROM ${CONTROLLED_GROUPS_SQL} cg JOIN counterparty c ON c."erpGroupLabel" = cg."groupErpId"
        WHERE c."isActive" = true AND (${teamRef}::text[] IS NULL OR c."managerErpId" = ANY(${teamRef}))),
    prim AS (SELECT DISTINCT m."counterpartyId", m."channelId" FROM territory_member m
        JOIN cp ON cp."counterpartyId" = m."counterpartyId" AND cp."channelId" = m."channelId"
        WHERE m.kind = 'primary' AND m."validFrom" <= ${todayRef}::date
          AND (m."validTo" IS NULL OR m."validTo" > ${todayRef}::date))
    SELECT (SELECT count(*) FROM cp)::float8 AS controlled,
           (SELECT count(*) FROM prim)::float8 AS "withPrimary",
           (SELECT count(*) FROM product WHERE "deletedAt" IS NULL AND enabled = true)::float8 AS products,
           (SELECT count(*) FROM territory_counterparty_product s
             JOIN cp ON cp."counterpartyId" = s."counterpartyId" AND cp."channelId" = s."channelId"
             JOIN product p ON p.id = s."productId" AND p."deletedAt" IS NULL AND p.enabled = true
             WHERE s."validFrom" <= ${todayRef}::date AND (s."validTo" IS NULL OR s."validTo" > ${todayRef}::date)
               AND NOT EXISTS (SELECT 1 FROM prim WHERE prim."counterpartyId" = s."counterpartyId"
                               AND prim."channelId" = s."channelId"))::float8 AS "sliceOnly"`;

// Product coverage of the controlled counterparties, kept apart from the counterparty coverage cards.
@Injectable()
export class ProductCoverageService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async summary(ctx: RequestContext): Promise<ProductCoverageDto> {
        const scope = await this.scopes.resolve(ctx);
        const today = todayIso();
        const team =
            scope.kind === 'all' ? null : scope.kind === 'team' ? (scope.teamErpIds ?? []) : [];
        const counts =
            team !== null && team.length === 0 ? null : await this.counts(ctx, today, team);
        const violations = await this.openViolations(ctx, scope, today);
        const pairs = counts ? counts.controlled * counts.products : 0;
        const withOne = counts ? counts.withPrimary * counts.products + counts.sliceOnly : 0;
        return {
            productTerritories: await this.productTerritories(ctx, scope, today),
            openOverlap: violations.get('overlap') ?? 0,
            openLost: violations.get('lost') ?? 0,
            openOverLimit: violations.get('over_limit') ?? 0,
            openGain: violations.get('gain') ?? 0,
            controlledCounterparties: counts?.controlled ?? 0,
            activeProducts: counts?.products ?? 0,
            pairs,
            pairsWithOneTerritory: withOne,
            pairsWithoutTerritory: pairs - withOne,
            coverageShare: pairs > 0 ? withOne / pairs : null,
        };
    }

    private async counts(
        ctx: RequestContext,
        today: string,
        team: string[] | null,
    ): Promise<Counts> {
        const [row] = await ctxQueryBounded<Counts>(
            this.connection,
            ctx,
            NUMBERS('$1', '$2'),
            [today, team],
            1,
        );
        return row;
    }

    private async openViolations(
        ctx: RequestContext,
        scope: TerritoryScope,
        today: string,
    ): Promise<Map<string, number>> {
        const qb = this.connection
            .getRepository(ctx, TerritoryProductViolation)
            .createQueryBuilder('v')
            .select('"v"."type"', 'type')
            .addSelect('count(*)::int', 'n')
            .where(`"v"."status" = 'open'`);
        const visibility = violationVisibility(scope, today);
        if (visibility) qb.andWhere(visibility.sql, visibility.params);
        const rows = await getRawManyBounded<{ type: string; n: number }>(
            qb.groupBy('"v"."type"'),
            10,
        );
        return new Map(rows.map(row => [row.type, row.n]));
    }

    private productTerritories(
        ctx: RequestContext,
        scope: TerritoryScope,
        today: string,
    ): Promise<number> {
        const qb = this.connection
            .getRepository(ctx, Territory)
            .createQueryBuilder('t')
            .where(`"t"."type" = 'product' AND "t"."status" = 'active'`);
        const visibility = visibilityClause(scope, today);
        if (visibility) qb.andWhere(visibility.sql, visibility.params);
        return qb.getCount();
    }
}
