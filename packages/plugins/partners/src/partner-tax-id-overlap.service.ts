import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService, type Counterparty } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, ctxQuery, partnerOwnerSql } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerScopeService } from './partner-scope.service';
import { TAX_ID_DIGITS_SQL, VALID_TAX_ID_SQL } from './partner-tax-id-sql';
import type { PartnerTaxIdOverlapDto } from './types';

const TAKE_CEILING = 50;
const PARTNERS_SHOWN = 10;
const TAX_ID = TAX_ID_DIGITS_SQL;
const VALID_TAX_ID = VALID_TAX_ID_SQL;

// Warn control: one valid tax id under several partners. Informational; merging stays a staff decision.
@Injectable()
export class PartnerTaxIdOverlapService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterpartyService: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        options: { take?: number | null; skip?: number | null } | null | undefined,
    ): Promise<{ items: PartnerTaxIdOverlapDto[]; totalItems: number }> {
        const qb = await this.overlapQuery(ctx);
        const [countSql, countParams] = qb.clone().orderBy().getQueryAndParameters();
        const [{ total }] = await ctxQuery<Array<{ total: string }>>(
            this.connection,
            ctx,
            `SELECT count(*) AS total FROM (${countSql}) t`,
            countParams,
        );
        const totalItems = Number(total);
        const take = Math.min(clampTake(options?.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        const rows = await qb
            .orderBy(TAX_ID, 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                taxId: string;
                partnerCount: string;
                counterpartyCount: string;
                partnerIds: number[];
            }>();
        const ids = [...new Set(rows.flatMap(r => r.partnerIds))];
        const partners = ids.length
            ? await this.connection
                  .getRepository(ctx, Partner)
                  .createQueryBuilder('p')
                  .select(['p.id', 'p.number', 'p.name'])
                  .where('"p"."id" IN (:...ids)', { ids })
                  .limit(ids.length)
                  .getMany()
            : [];
        const byId = new Map(partners.map(p => [Number(p.id), p]));
        const items = rows.map(r => ({
            taxId: r.taxId,
            partnerCount: Number(r.partnerCount),
            counterpartyCount: Number(r.counterpartyCount),
            partners: r.partnerIds.flatMap(id => {
                const p = byId.get(id);
                return p ? [{ id, number: p.number, name: p.name }] : [];
            }),
        }));
        return { items, totalItems };
    }

    // Open links of counterparties the caller sees, to live partners in the caller's scope.
    private async overlapQuery(ctx: RequestContext): Promise<SelectQueryBuilder<Counterparty>> {
        const scope = await this.scopes.resolve(ctx);
        const qb = (await this.counterpartyService.visibleFilteredQb(ctx, {}, true))
            .innerJoin(
                PartnerCounterparty,
                'l',
                '"l"."counterpartyId" = "c"."id" AND "l"."validTo" IS NULL',
            )
            .innerJoin(
                Partner,
                'p',
                '"p"."id" = "l"."partnerId" AND "p"."retiredIntoPartnerId" IS NULL',
            )
            .select(TAX_ID, 'taxId')
            .addSelect('count(DISTINCT "l"."partnerId")', 'partnerCount')
            .addSelect('count(DISTINCT "c"."id")', 'counterpartyCount')
            .addSelect(
                `(array_agg(DISTINCT "l"."partnerId" ORDER BY "l"."partnerId"))[1:${PARTNERS_SHOWN}]`,
                'partnerIds',
            )
            .andWhere(VALID_TAX_ID)
            .groupBy(TAX_ID)
            .having('count(DISTINCT "l"."partnerId") > 1');
        if (!scope.all) {
            if (!scope.administratorIds.length) qb.andWhere('1 = 0');
            else
                qb.andWhere(`${partnerOwnerSql('"p"."id"')} IN (:...scopeIds)`, {
                    scopeIds: scope.administratorIds,
                });
        }
        return qb;
    }
}
