import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Partner } from '@mivend/plugin-partners';
import { Territory } from '@mivend/plugin-territories';
import {
    applyListFilter,
    applyListSort,
    clampSkip,
    clampTake,
    getRawManyBounded,
    likeTerm,
    type ListQueryConfig,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { SalesPlanVersionRange } from './entities/sales-plan-version-range.entity';
import type { FrozenListOptions } from './sales-plan-frozen-partners.service';
import { SalesPlanFrozenScopeService, type VisibleNames } from './sales-plan-frozen-scope.service';

export interface FrozenPairDto {
    id: string;
    partnerUuid: string;
    partnerId: string | null;
    partnerNumber: string | null;
    partnerName: string | null;
    productErpId: string;
    productName: string | null;
    productCode: string | null;
    productTerritoryId: string;
    productTerritoryName: string | null;
    validFrom: string;
    validTo: string | null;
}

export interface FrozenPairPage {
    territoryType: string | null;
    items: FrozenPairDto[];
    totalItems: number;
    productTerritories: Array<{ id: string; name: string }>;
}

const TERRITORY_CEILING = 1_000;

const PRODUCT_NAME = `(SELECT "pt"."name" FROM "product" "pr"
    JOIN "product_translation" "pt" ON "pt"."baseId" = "pr"."id"
    WHERE "pr"."customFieldsExternalid" = "r"."productErpId"
    ORDER BY ("pr"."deletedAt" IS NOT NULL), ("pt"."languageCode" = :frozenLanguage) DESC, "pt"."id" LIMIT 1)`;

const PRODUCT_CODE = `(SELECT "pv"."sku" FROM "product" "pr"
    JOIN "product_variant" "pv" ON "pv"."productId" = "pr"."id" AND "pv"."deletedAt" IS NULL
    WHERE "pr"."customFieldsExternalid" = "r"."productErpId"
    ORDER BY ("pr"."deletedAt" IS NOT NULL), "pv"."id" LIMIT 1)`;

const config = (names: VisibleNames, sort?: boolean): ListQueryConfig => ({
    fields: {
        partner: { kind: 'string', sql: sort ? '"visibleName"' : names.name },
        partnerId: { kind: 'id', sql: names.id },
        productName: { kind: 'string', sql: sort ? '"productName"' : PRODUCT_NAME },
        productCode: { kind: 'string', sql: PRODUCT_CODE },
        productTerritoryId: { kind: 'id', sql: '"r"."productTerritoryId"' },
        validFrom: { kind: 'date', sql: '"r"."validFrom"' },
    },
    sortable: ['partner', 'productName', 'validFrom'],
    paramPrefix: 'frozenPair',
    defaultSql: '"visibleName"',
    tiebreakerSql: '"r"."id"',
});

// One server page of the frozen product ranges of the visible partners.
@Injectable()
export class SalesPlanFrozenPairsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scope: SalesPlanFrozenScopeService,
    ) {}

    async list(
        ctx: RequestContext,
        versionId: number,
        options: FrozenListOptions | null | undefined,
    ): Promise<FrozenPairPage> {
        const view = await this.scope.view(ctx, versionId);
        const empty: FrozenPairPage = {
            territoryType: view?.territoryType ?? null,
            items: [],
            totalItems: 0,
            productTerritories: [],
        };
        if (!view || view.partners.length === 0) return empty;
        const names = await this.scope.names(ctx);
        const base = (): SelectQueryBuilder<SalesPlanVersionRange> =>
            this.connection
                .getRepository(ctx, SalesPlanVersionRange)
                .createQueryBuilder('r')
                .innerJoin(Partner, 'm', '"m"."uuid" = "r"."partnerUuid"')
                .leftJoin(Territory, 't', '"t"."id" = "r"."productTerritoryId"')
                .where('"r"."versionId" = :frozenVersion', { frozenVersion: versionId })
                .andWhere('"r"."partnerUuid"::text = ANY(:frozenPartners)', {
                    frozenPartners: view.partners,
                })
                .setParameters({ ...names.params, frozenLanguage: ctx.languageCode });
        const territories = await getRawManyBounded<{ id: number; name: string }>(
            base()
                .select('"r"."productTerritoryId"', 'id')
                .addSelect('"t"."name"', 'name')
                .groupBy('"r"."productTerritoryId"')
                .addGroupBy('"t"."name"'),
            TERRITORY_CEILING,
        );
        const productTerritories = territories.map(t => ({ id: String(t.id), name: t.name ?? '' }));
        const qb = base();
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere(
                `(${names.name} ILIKE :frozenSearch OR ${PRODUCT_NAME} ILIKE :frozenSearch OR ${PRODUCT_CODE} ILIKE :frozenSearch)`,
                { frozenSearch: likeTerm(term) },
            );
        }
        applyListFilter(config(names), qb, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { ...empty, totalItems, productTerritories };
        qb.select('"r"."id"', 'id')
            .addSelect('"r"."partnerUuid"', 'partnerUuid')
            .addSelect(names.id, 'partnerId')
            .addSelect(names.number, 'partnerNumber')
            .addSelect(names.name, 'visibleName')
            .addSelect('"r"."productErpId"', 'productErpId')
            .addSelect(PRODUCT_NAME, 'productName')
            .addSelect(PRODUCT_CODE, 'productCode')
            .addSelect('"r"."productTerritoryId"', 'productTerritoryId')
            .addSelect('"t"."name"', 'productTerritoryName')
            .addSelect('"r"."validFrom"::text', 'validFrom')
            .addSelect('("r"."validTo" - 1)::text', 'validTo');
        applyListSort(config(names, true), qb, options?.sort ?? { partner: 'ASC' });
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<Record<string, string | number | null>>();
        const text = (value: string | number | null): string | null =>
            value === null ? null : String(value);
        return {
            ...empty,
            totalItems,
            productTerritories,
            items: rows.map(row => ({
                id: String(row.id),
                partnerUuid: String(row.partnerUuid),
                partnerId: text(row.partnerId),
                partnerNumber: text(row.partnerNumber),
                partnerName: text(row.visibleName),
                productErpId: String(row.productErpId),
                productName: text(row.productName),
                productCode: text(row.productCode),
                productTerritoryId: String(row.productTerritoryId),
                productTerritoryName: text(row.productTerritoryName),
                validFrom: String(row.validFrom),
                validTo: text(row.validTo),
            })),
        };
    }
}
