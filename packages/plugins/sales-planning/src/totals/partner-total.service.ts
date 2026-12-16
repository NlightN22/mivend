import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import {
    applyListFilter,
    applyListSort,
    clampSkip,
    clampTake,
    findBounded,
    getRawManyBounded,
    likeTerm,
} from 'shared';
import { In } from 'typeorm';
import { Territory } from '@mivend/plugin-territories';

import { countRows, pageWithTotal } from '../coverage/plan-coverage-page';
import { PARTNER_TOTAL_LIST } from './partner-total-list-query';
import {
    partnerParts,
    type MembershipRow,
    type PlanDetailRow,
    type TerritoryLabel,
} from './partner-total-parts';
import { SalesPlanPartnerAccessService } from '../sales-plan-partner-access.service';
import { PartnerTotalPeopleService } from './partner-total-people.service';
import { PartnerTotalScopeService, type TotalQueryBase } from './partner-total-scope.service';
import {
    partnerRows,
    partnerTotalCtes,
    membershipRows,
    partDetailCtes,
    planDetailRows,
} from './partner-total-sql';
import type {
    PartnerTotalDto,
    PartnerTotalFlags,
    PartnerTotalListArgs,
    PartnerTotalPeriod,
} from './partner-total.types';

export const MAX_TOTAL_IDS = 200;
const DETAIL_CEILING = 20_000;

interface PartnerRow extends PartnerTotalFlags {
    partnerId: number;
    partnerName: string | null;
    partnerNumber: string | null;
    total: number | null;
    primaryAmount: number | null;
    productAmount: number | null;
}

const amount = (value: number | null): number | null => (value === null ? null : Number(value));

// The consolidated plan total per partner, read only: primary and product territory plans, nothing stored.
@Injectable()
export class PartnerTotalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerTotalScopeService,
        private readonly people: PartnerTotalPeopleService,
        private readonly partnerAccess: SalesPlanPartnerAccessService,
    ) {}

    async list(
        ctx: RequestContext,
        period: PartnerTotalPeriod,
        person: string | null,
        args: PartnerTotalListArgs,
    ): Promise<{ items: PartnerTotalDto[]; totalItems: number; hiddenPartners: number }> {
        const base = await this.scopes.base(ctx, period);
        const visible = await this.partnerAccess.visibleSql(ctx, 'p');
        const qb = this.partners(ctx, base, visible);
        const placed = await this.people.placedUnder(ctx, base, person, args.directOnly ?? false);
        if (placed) {
            const ids = placed.filter((id): id is string => id !== null);
            const clauses = [
                ...(ids.length ? ['u."person" IN (:...ctPlaced)'] : []),
                ...(placed.includes(null) ? ['u."person" IS NULL'] : []),
            ];
            qb.andWhere(clauses.length ? `(${clauses.join(' OR ')})` : '1 = 0', {
                ...(ids.length ? { ctPlaced: ids } : {}),
            });
        }
        const term = args.search?.trim();
        if (term) {
            qb.andWhere('(u."partnerName" ILIKE :ctSearch OR u."partnerNumber" ILIKE :ctSearch)', {
                ctSearch: likeTerm(term),
            });
        }
        applyListFilter(PARTNER_TOTAL_LIST, qb, args.filter ?? undefined);
        const hiddenPartners = visible
            ? await countRows(qb.clone().andWhere('u."partnerName" IS NULL'))
            : 0;
        const take = clampTake(args.take ?? undefined);
        if (take === 0) return { items: [], totalItems: await countRows(qb), hiddenPartners };
        qb.select('u.*');
        applyListSort(PARTNER_TOTAL_LIST, qb, args.sort ?? undefined);
        const page = await pageWithTotal<PartnerRow>(qb, clampSkip(args.skip ?? undefined), take);
        return {
            totalItems: page.totalItems,
            hiddenPartners,
            items: await this.detail(ctx, base, period, page.items),
        };
    }

    // The totals of named partners (a page of a plan); a partner with no part the caller sees is left out.
    async forPartners(
        ctx: RequestContext,
        period: PartnerTotalPeriod,
        partnerIds: readonly number[],
    ): Promise<PartnerTotalDto[]> {
        if (partnerIds.length > MAX_TOTAL_IDS) {
            throw new UserInputError(`At most ${MAX_TOTAL_IDS} partners at once`);
        }
        const base = await this.scopes.base(ctx, period);
        if (partnerIds.length === 0) return [];
        const qb = this.partners(ctx, base, await this.partnerAccess.visibleSql(ctx, 'p'))
            .andWhere('u."partnerId" IN (:...ctOnly)', { ctOnly: partnerIds })
            .select('u.*');
        const rows = await getRawManyBounded<PartnerRow>(qb, MAX_TOTAL_IDS);
        return this.detail(ctx, base, period, rows);
    }

    private partners(
        ctx: RequestContext,
        base: TotalQueryBase,
        visible: { sql: string; params: Record<string, unknown> } | null,
    ) {
        const ctes = partnerTotalCtes(base.visibility, base.team !== null);
        return this.scopes.from(ctx, ctes, partnerRows(visible?.sql ?? null), {
            ...base.params,
            ...visible?.params,
        });
    }

    private async detail(
        ctx: RequestContext,
        base: TotalQueryBase,
        period: PartnerTotalPeriod,
        rows: readonly PartnerRow[],
    ): Promise<PartnerTotalDto[]> {
        if (rows.length === 0) return [];
        const params = { ...base.params, ctIds: rows.map(row => row.partnerId) };
        const ctes = partDetailCtes(base.visibility);
        const plans = await getRawManyBounded<PlanDetailRow>(
            this.scopes.from(ctx, ctes, planDetailRows(), params).select('u.*'),
            DETAIL_CEILING,
        );
        const memberships = await getRawManyBounded<MembershipRow>(
            this.scopes.from(ctx, ctes, membershipRows(), params).select('u.*'),
            DETAIL_CEILING,
        );
        const territories = await this.territoryLabels(ctx, [
            ...new Set([...plans, ...memberships].map(row => row.territoryId)),
        ]);
        return rows.map(row => ({
            partnerId: String(row.partnerId),
            partnerName: row.partnerName,
            partnerNumber: row.partnerNumber,
            total: amount(row.total),
            primaryAmount: amount(row.primaryAmount),
            productAmount: amount(row.productAmount),
            missingPrimary: row.missingPrimary,
            missingProduct: row.missingProduct,
            draftOnly: row.draftOnly,
            notAdded: row.notAdded,
            otherTerritory: row.otherTerritory,
            ...partnerParts(
                period,
                plans.filter(p => p.partnerId === row.partnerId),
                memberships.filter(m => m.partnerId === row.partnerId),
                territories,
            ),
        }));
    }

    private async territoryLabels(
        ctx: RequestContext,
        ids: number[],
    ): Promise<Map<number, TerritoryLabel>> {
        if (ids.length === 0) return new Map();
        const rows = await findBounded(
            this.connection.getRepository(ctx, Territory),
            { where: { id: In(ids) }, relations: { salesChannel: true } },
            ids.length,
        );
        return new Map(
            rows.map(t => [
                Number(t.id),
                {
                    id: Number(t.id),
                    name: t.name,
                    type: t.type,
                    channelName: t.salesChannel?.name ?? '',
                },
            ]),
        );
    }
}
