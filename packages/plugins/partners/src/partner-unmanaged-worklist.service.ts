import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, type ListFilter } from 'shared';

import { Partner } from './entities/partner.entity';
import { applyPartnerFilter, applyPartnerSort } from './partner-list-query';
import { partnerErpManagersSql, partnerGroupNamesSql } from './partner-defect-columns-sql';
import { PARTNER_WITHOUT_MANAGER_SQL } from './partner-defect-sql';
import { PartnerScopeService } from './partner-scope.service';

const TAKE_CEILING = 50;

export interface UnmanagedPartnerDto {
    id: number;
    number: string;
    name: string;
    counterpartyCount: number;
    groupNames: string[];
    erpManagers: string[];
    createdAt: Date;
}

interface Row {
    id: string;
    number: string;
    name: string;
    counterpartyCount: string;
    groupNames: string[];
    erpManagers: string[];
    createdAt: Date;
}

// Active partners with no responsible manager, with the groups and ERP managers of their visible counterparties. A limited scope sees one when it sees a counterparty of its open links.
@Injectable()
export class PartnerUnmanagedWorklistService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        args: { filter?: ListFilter | null; take?: number | null; skip?: number | null },
    ): Promise<{ items: UnmanagedPartnerDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        // "Has no manager" is an owner fact, which a linked caller does not get.
        if (!scope.all && scope.administratorIds.length === 0) return { items: [], totalItems: 0 };
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        const seen = visible ? ` AND "l"."counterpartyId"::text IN (${visible.sql})` : '';
        const open = `"l"."partnerId" = "p"."id" AND "l"."validTo" IS NULL${seen}`;
        const openLinks = `FROM "partner_counterparty" "l" WHERE ${open}`;
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('p')
            .where(PARTNER_WITHOUT_MANAGER_SQL);
        if (visible) qb.setParameters(visible.params);
        if (!scope.all) qb.andWhere(`EXISTS (SELECT 1 ${openLinks})`);
        applyPartnerFilter(qb, args.filter ?? undefined, visible);
        const totalItems = await qb.getCount();
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        applyPartnerSort(qb, undefined);
        const rows = await qb
            .select('"p"."id"', 'id')
            .addSelect('"p"."number"', 'number')
            .addSelect('"p"."name"', 'name')
            .addSelect('"p"."createdAt"', 'createdAt')
            .addSelect(`(SELECT count(*) ${openLinks})`, 'counterpartyCount')
            .addSelect(partnerGroupNamesSql(open), 'groupNames')
            .addSelect(partnerErpManagersSql(open), 'erpManagers')
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return {
            items: rows.map(r => ({
                id: Number(r.id),
                number: r.number,
                name: r.name,
                counterpartyCount: Number(r.counterpartyCount),
                groupNames: r.groupNames ?? [],
                erpManagers: r.erpManagers ?? [],
                createdAt: r.createdAt,
            })),
            totalItems,
        };
    }
}
