import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { getRawManyBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { AdministratorDirectory, type AssigneeCandidate } from './administrator-directory';
import { todayIso } from './date-rules';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { visibilityClause } from './scope-rules';
import { TerritoryScopeService } from './territory-scope.service';

const PEOPLE_CEILING = 5_000;

export interface TerritoryFilterPeople {
    heads: AssigneeCandidate[];
    assignees: AssigneeCandidate[];
}

// The list filter options: only persons the visible territories already show as head or current assignee.
@Injectable()
export class TerritoryPeopleService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly directory: AdministratorDirectory,
    ) {}

    async filterPeople(ctx: RequestContext): Promise<TerritoryFilterPeople> {
        const scope = await this.scopes.resolve(ctx);
        const day = todayIso();
        const visible = (): SelectQueryBuilder<Territory> => {
            const qb = this.connection.getRepository(ctx, Territory).createQueryBuilder('t');
            const visibility = visibilityClause(scope, day);
            if (visibility) qb.where(visibility.sql, visibility.params);
            return qb;
        };
        const heads = await this.idsOf(
            visible().select('"t"."headAdministratorId"', 'id').distinct(true),
        );
        const assignees = await this.idsOf(
            visible()
                .innerJoin(
                    TerritoryAssignee,
                    'a',
                    '"a"."territoryId" = "t"."id" AND "a"."validFrom" <= :day AND ("a"."validTo" IS NULL OR "a"."validTo" > :day)',
                    { day },
                )
                .select('"a"."administratorId"', 'id')
                .andWhere('"a"."administratorId" IS NOT NULL')
                .distinct(true),
        );
        const names = await this.directory.names(ctx, [...heads, ...assignees]);
        const people = (ids: string[]): AssigneeCandidate[] =>
            ids
                .map(id => ({ id, name: names.get(id) || `#${id}` }))
                .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
        return { heads: people(heads), assignees: people(assignees) };
    }

    private async idsOf(qb: SelectQueryBuilder<Territory>): Promise<string[]> {
        const rows = await getRawManyBounded<{ id: string }>(qb, PEOPLE_CEILING);
        return rows.map(row => row.id);
    }
}
