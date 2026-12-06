import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { Counterparty, CounterpartyService } from '@mivend/plugin-counterparty';
import { getRawManyBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { todayIso } from '../date-rules';
import { Territory } from '../entities/territory.entity';
import { TerritoryMember } from '../entities/territory-member.entity';
import { visibilityClause } from '../scope-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import { applyFadingFilter } from './fading-list-query';
import { withTeams } from './fading-team-filter';
import type { FadingListOptions } from './fading.types';

// More than the analytics service takes in one call: the caller learns it is too large instead of getting a part.
export const MAX_BASE_CUSTOMERS = 50_000;

export const likeTerm = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// The customers the caller may work: members of the territories the caller sees (own and reporting team), visible counterparties only.
@Injectable()
export class FadingBaseService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly counterparties: CounterpartyService,
        private readonly hierarchy: ReportingHierarchyService,
    ) {}

    async memberQuery(ctx: RequestContext): Promise<SelectQueryBuilder<TerritoryMember>> {
        const today = todayIso();
        const scope = await this.scopes.resolve(ctx);
        const qb = this.connection
            .getRepository(ctx, TerritoryMember)
            .createQueryBuilder('m')
            .innerJoin(Territory, 't', '"t"."id" = "m"."territoryId"')
            .innerJoin(Counterparty, 'c', '"c"."id" = "m"."counterpartyId"')
            .where(`"m"."kind" = 'primary' AND "m"."validFrom" <= :fadingToday`)
            .andWhere('("m"."validTo" IS NULL OR "m"."validTo" > :fadingToday)')
            .andWhere(`"c"."erpId" <> ''`)
            .setParameter('fadingToday', today);
        const visibility = visibilityClause(scope, today);
        if (visibility) qb.andWhere(visibility.sql, visibility.params);
        const visible = await this.counterparties.visibleErpIdsSql(ctx);
        if (visible) qb.andWhere(`"c"."erpId" IN (${visible.sql})`, visible.params);
        return qb;
    }

    // ERP ids for the analytics service; throws QueryTooLargeError over the ceiling.
    async customerErpIds(ctx: RequestContext, options: FadingListOptions): Promise<string[]> {
        const qb = (await this.memberQuery(ctx)).select('DISTINCT "c"."erpId"', 'erpId');
        const term = options.search?.trim();
        if (term) {
            qb.andWhere(
                '("c"."shortName" ILIKE :fadingSearch OR "c"."erpId" ILIKE :fadingSearch)',
                {
                    fadingSearch: likeTerm(term),
                },
            );
        }
        applyFadingFilter(qb, await withTeams(ctx, this.hierarchy, options.filter ?? undefined));
        const rows = await getRawManyBounded<{ erpId: string }>(
            qb.orderBy('"c"."erpId"'),
            MAX_BASE_CUSTOMERS,
        );
        return rows.map(row => row.erpId);
    }
}
