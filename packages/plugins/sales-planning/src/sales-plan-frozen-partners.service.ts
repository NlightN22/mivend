import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Partner } from '@mivend/plugin-partners';
import {
    applyListFilter,
    applyListSort,
    clampSkip,
    clampTake,
    likeTerm,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanFrozenScopeService, type VisibleNames } from './sales-plan-frozen-scope.service';

export interface FrozenListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

export interface FrozenPartnerDto {
    id: string;
    partnerId: string | null;
    partnerNumber: string | null;
    partnerName: string | null;
    member: boolean;
    lineId: string | null;
    amount: number | null;
    proposalAmount: number | null;
}

const MEMBERSHIP = `CASE WHEN "m"."uuid"::text = ANY(:frozenMembers) THEN 'member' ELSE 'added' END`;

const config = (names: VisibleNames, sortName: string): ListQueryConfig => ({
    fields: {
        partner: { kind: 'string', sql: sortName },
        partnerId: { kind: 'id', sql: names.id },
        membership: { kind: 'string', sql: MEMBERSHIP, operators: ['eq', 'notEq', 'in', 'notIn'] },
        amount: { kind: 'number', sql: '"l"."amount"' },
    },
    sortable: ['partner', 'amount'],
    paramPrefix: 'frozenPartner',
    defaultSql: '"visibleName"',
    tiebreakerSql: '"m"."id"',
});

// One server page of the partners of a frozen composition with the caller's lines of one metric.
@Injectable()
export class SalesPlanFrozenPartnersService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scope: SalesPlanFrozenScopeService,
    ) {}

    async list(
        ctx: RequestContext,
        versionId: number,
        metric: string,
        options: FrozenListOptions | null | undefined,
    ): Promise<{ items: FrozenPartnerDto[]; totalItems: number; hiddenPartners: number }> {
        const view = await this.scope.view(ctx, versionId);
        if (!view || view.partners.length === 0) {
            return { items: [], totalItems: 0, hiddenPartners: 0 };
        }
        const names = await this.scope.names(ctx);
        const lineIds = view.partnerLines.filter(l => l.metric === metric).map(l => l.id);
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('m')
            .leftJoin(
                sub =>
                    sub
                        .select('"x"."subjectId"', 'subjectId')
                        .addSelect('MIN("x"."id")', 'lineId')
                        .addSelect('SUM("x"."amount")', 'amount')
                        .addSelect('SUM("x"."proposalAmount")', 'proposal')
                        .from(SalesPlanLine, 'x')
                        .where('"x"."id" = ANY(:frozenLines)')
                        .groupBy('"x"."subjectId"'),
                'l',
                '"l"."subjectId" = "m"."uuid"::text',
            )
            .where('"m"."uuid"::text = ANY(:frozenPartners)')
            .setParameters({
                ...names.params,
                frozenPartners: view.partners,
                frozenMembers: view.members,
                frozenLines: lineIds,
            });
        const term = options?.search?.trim();
        if (term)
            qb.andWhere(`${names.name} ILIKE :frozenSearch`, { frozenSearch: likeTerm(term) });
        applyListFilter(config(names, names.name), qb, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        // Partners of the list outside the caller's partner scope: listed without a name, never silently dropped.
        const hiddenPartners = await qb.clone().andWhere(`${names.id} IS NULL`).getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems, hiddenPartners };
        qb.select('"m"."uuid"', 'uuid')
            .addSelect(names.id, 'partnerId')
            .addSelect(names.number, 'partnerNumber')
            .addSelect(names.name, 'visibleName')
            .addSelect(MEMBERSHIP, 'membership')
            .addSelect('"l"."lineId"', 'lineId')
            .addSelect('"l"."amount"', 'amount')
            .addSelect('"l"."proposal"', 'proposal');
        applyListSort(
            { ...config(names, '"visibleName"') },
            qb,
            options?.sort ?? { partner: 'ASC' },
        );
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<Record<string, string | number | null>>();
        const money = (value: string | number | null): number | null =>
            value === null ? null : Number(value);
        return {
            totalItems,
            hiddenPartners,
            items: rows.map(row => ({
                id: String(row.uuid),
                partnerId: row.partnerId === null ? null : String(row.partnerId),
                partnerNumber: row.partnerNumber === null ? null : String(row.partnerNumber),
                partnerName: row.visibleName === null ? null : String(row.visibleName),
                member: row.membership === 'member',
                lineId: row.lineId === null ? null : String(row.lineId),
                amount: money(row.amount),
                proposalAmount: money(row.proposal),
            })),
        };
    }
}
