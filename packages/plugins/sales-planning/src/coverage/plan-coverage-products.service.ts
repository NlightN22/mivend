import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { likeTerm } from 'shared';

import { SalesPlan } from '../entities/sales-plan.entity';
import { PlanCoverageService } from './plan-coverage.service';
import type { PlanCoveragePage } from './plan-coverage.types';

const MAX_PRODUCTS_TAKE = 50;

export interface OutsidePlanProductDto {
    id: string;
    name: string;
    code: string | null;
    brandName: string | null;
}

const NAME = `COALESCE((SELECT pt."name" FROM "product_translation" pt WHERE pt."baseId" = p."id" ORDER BY pt."id" LIMIT 1), '')`;

// The drill-down of one customer of one product territory: its pairs outside the approved plan.
@Injectable()
export class PlanCoverageProductsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly coverage: PlanCoverageService,
    ) {}

    async products(
        ctx: RequestContext,
        args: {
            territoryId: number;
            counterpartyId: number;
            search?: string | null;
            skip?: number | null;
            take?: number | null;
        },
    ): Promise<PlanCoveragePage<OutsidePlanProductDto>> {
        const base = await this.coverage.base(ctx, 'product');
        const manager = this.connection.getRepository(ctx, SalesPlan).manager;
        const qb = manager
            .createQueryBuilder()
            .from(
                `(WITH ${base.ctes} SELECT p."id"::text AS "id", ${NAME} AS "name", p."customFieldsExternalid" AS "code",
                    mf."name" AS "brandName", outp."territoryId", outp."counterpartyId"
                  FROM outp JOIN "product" p ON p."id" = outp."productId"
                  LEFT JOIN "manufacturer" mf ON mf."id" = p."customFieldsManufacturerid")`,
                'u',
            )
            .where('u."territoryId" = :pcTerritory AND u."counterpartyId" = :pcCounterparty')
            .setParameters({
                ...base.params,
                pcTerritory: args.territoryId,
                pcCounterparty: args.counterpartyId,
            });
        // A pair of an unseen territory and a customer with nothing outside answer the same.
        if (!(await qb.clone().select('1').limit(1).getRawOne())) {
            throw new EntityNotFoundError('Counterparty', args.counterpartyId);
        }
        const term = args.search?.trim();
        if (term) {
            qb.andWhere('(u."name" ILIKE :pcSearch OR u."code" ILIKE :pcSearch)', {
                pcSearch: likeTerm(term),
            });
        }
        const count = await qb
            .clone()
            .select('count(*)::int', 'total')
            .getRawOne<{ total: number }>();
        const items = await qb
            .select(['u."id" AS "id"', 'u."name" AS "name"', 'u."code" AS "code"'])
            .addSelect('u."brandName"', 'brandName')
            .orderBy('u."name"')
            .addOrderBy('u."id"')
            .offset(Math.max(Math.trunc(args.skip ?? 0), 0))
            .limit(
                Math.min(
                    Math.max(Math.trunc(args.take ?? MAX_PRODUCTS_TAKE), 1),
                    MAX_PRODUCTS_TAKE,
                ),
            )
            .getRawMany<OutsidePlanProductDto>();
        return { items, totalItems: count?.total ?? 0 };
    }
}
