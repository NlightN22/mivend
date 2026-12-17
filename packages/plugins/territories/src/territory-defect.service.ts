import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake } from 'shared';

import { todayIso } from './date-rules';
import { Territory } from './entities/territory.entity';
import { visibilityClause } from './scope-rules';
import { TerritoryScopeService } from './territory-scope.service';

export interface TerritoryDefectDto {
    id: string;
    uuid: string;
    name: string;
    departmentErpId: string;
    channelName: string;
    headMissing: boolean;
    responsibleMissing: boolean;
}

const HEAD_MISSING = `btrim(coalesce(t."headAdministratorId", '')) = ''`;
const RESPONSIBLE_MISSING = (today: string): string =>
    `NOT EXISTS (SELECT 1 FROM "territory_assignee" "ta" WHERE "ta"."territoryId" = t.id
        AND "ta"."validFrom" <= DATE '${today}' AND ("ta"."validTo" IS NULL OR "ta"."validTo" > DATE '${today}'))`;

// Data-quality worklist: active territories saved before head and responsible became required; read-only, never backfilled.
@Injectable()
export class TerritoryDefectService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async withoutHeadOrResponsible(
        ctx: RequestContext,
        options: { take?: number | null; skip?: number | null } | null | undefined,
    ): Promise<{ items: TerritoryDefectDto[]; totalItems: number }> {
        const today = todayIso();
        const scope = await this.scopes.resolve(ctx);
        const qb = this.connection
            .getRepository(ctx, Territory)
            .createQueryBuilder('t')
            .where(`t."status" = 'active'`)
            .andWhere(`(${HEAD_MISSING} OR ${RESPONSIBLE_MISSING(today)})`);
        const visibility = visibilityClause(scope, today);
        if (visibility) qb.andWhere(visibility.sql, visibility.params);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .select([
                't.id AS "id"',
                't.uuid AS "uuid"',
                't.name AS "name"',
                't."departmentErpId" AS "departmentErpId"',
            ])
            .addSelect(
                `(SELECT ch."name" FROM "sales_channel" ch WHERE ch.id = t."channelId")`,
                'channelName',
            )
            .addSelect(HEAD_MISSING, 'headMissing')
            .addSelect(RESPONSIBLE_MISSING(today), 'responsibleMissing')
            .orderBy('t.id', 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<Omit<TerritoryDefectDto, 'id'> & { id: number }>();
        return { items: rows.map(row => ({ ...row, id: String(row.id) })), totalItems };
    }
}
