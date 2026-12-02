import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake } from 'shared';

import { todayIso } from '../date-rules';
import { TerritoryProductViolation } from '../entities/territory-product-violation.entity';
import { TerritoryScopeService } from '../territory-scope.service';
import type { TerritoryListOptions } from '../types';
import { applyViolationFilter, applyViolationSort, violationVisibility } from './violation-query';

export interface ProductViolationDto {
    id: string;
    uuid: string;
    type: string;
    status: string;
    territoryId: string;
    territoryName: string;
    otherTerritoryId: string | null;
    otherTerritoryName: string | null;
    counterpartyId: string | null;
    counterpartyErpId: string | null;
    counterpartyName: string | null;
    productCount: number;
    detectedAt: string;
    resolvedAt: string | null;
}

interface Row {
    id: number;
    uuid: string;
    type: string;
    status: string;
    territoryId: number;
    territoryName: string;
    otherTerritoryId: number | null;
    otherTerritoryName: string | null;
    counterpartyId: number | null;
    counterpartyErpId: string | null;
    counterpartyName: string | null;
    productCount: number;
    detectedAt: Date;
    resolvedAt: Date | null;
}

const idOrNull = (id: number | null): string | null => (id === null ? null : String(id));

@Injectable()
export class ViolationReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async list(
        ctx: RequestContext,
        options: Omit<TerritoryListOptions, 'search'> | null | undefined,
    ): Promise<{ items: ProductViolationDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        const qb = this.connection
            .getRepository(ctx, TerritoryProductViolation)
            .createQueryBuilder('v');
        const visibility = violationVisibility(scope, todayIso());
        if (visibility) qb.where(visibility.sql, visibility.params);
        applyViolationFilter(qb, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyViolationSort(qb, options?.sort ?? undefined);
        const rows = await qb
            .innerJoin('territory', 't', '"t"."id" = "v"."territoryId"')
            .leftJoin('territory', 'o', '"o"."id" = "v"."otherTerritoryId"')
            .leftJoin('counterparty', 'c', '"c"."id" = "v"."counterpartyId"')
            .select(['"v"."id" AS "id"', '"v"."uuid" AS "uuid"', '"v"."type" AS "type"'])
            .addSelect('"v"."status"', 'status')
            .addSelect('"v"."territoryId"', 'territoryId')
            .addSelect('"t"."name"', 'territoryName')
            .addSelect('"v"."otherTerritoryId"', 'otherTerritoryId')
            .addSelect('"o"."name"', 'otherTerritoryName')
            .addSelect('"v"."counterpartyId"', 'counterpartyId')
            .addSelect('"c"."erpId"', 'counterpartyErpId')
            .addSelect('"c"."shortName"', 'counterpartyName')
            .addSelect('"v"."productCount"', 'productCount')
            .addSelect('"v"."detectedAt"', 'detectedAt')
            .addSelect('"v"."resolvedAt"', 'resolvedAt')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return {
            items: rows.map(row => ({
                id: String(row.id),
                uuid: row.uuid,
                type: row.type,
                status: row.status,
                territoryId: String(row.territoryId),
                territoryName: row.territoryName,
                otherTerritoryId: idOrNull(row.otherTerritoryId),
                otherTerritoryName: row.otherTerritoryName,
                counterpartyId: idOrNull(row.counterpartyId),
                counterpartyErpId: row.counterpartyErpId,
                counterpartyName: row.counterpartyName,
                productCount: row.productCount,
                detectedAt: row.detectedAt.toISOString(),
                resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
            })),
            totalItems,
        };
    }
}
