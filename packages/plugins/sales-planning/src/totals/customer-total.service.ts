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
import { CUSTOMER_TOTAL_LIST } from './customer-total-list-query';
import {
    customerParts,
    type MembershipRow,
    type PlanDetailRow,
    type TerritoryLabel,
} from './customer-total-parts';
import { CustomerTotalPeopleService } from './customer-total-people.service';
import { CustomerTotalScopeService, type TotalQueryBase } from './customer-total-scope.service';
import {
    customerRows,
    customerTotalCtes,
    membershipRows,
    partDetailCtes,
    planDetailRows,
} from './customer-total-sql';
import type {
    CustomerTotalDto,
    CustomerTotalFlags,
    CustomerTotalListArgs,
    CustomerTotalPeriod,
} from './customer-total.types';

export const MAX_TOTAL_IDS = 200;
const DETAIL_CEILING = 20_000;

interface CustomerRow extends CustomerTotalFlags {
    counterpartyId: number;
    counterpartyName: string;
    total: number | null;
    primaryAmount: number | null;
    productAmount: number | null;
}

const amount = (value: number | null): number | null => (value === null ? null : Number(value));

// The consolidated plan total per customer, read only: primary and product territory plans, nothing stored.
@Injectable()
export class CustomerTotalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: CustomerTotalScopeService,
        private readonly people: CustomerTotalPeopleService,
    ) {}

    async list(
        ctx: RequestContext,
        period: CustomerTotalPeriod,
        person: string | null,
        args: CustomerTotalListArgs,
    ): Promise<{ items: CustomerTotalDto[]; totalItems: number }> {
        const base = await this.scopes.base(ctx, period);
        const qb = this.customers(ctx, base);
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
            qb.andWhere(
                '(u."counterpartyName" ILIKE :ctSearch OR u."counterpartyErpId" ILIKE :ctSearch)',
                { ctSearch: likeTerm(term) },
            );
        }
        applyListFilter(CUSTOMER_TOTAL_LIST, qb, args.filter ?? undefined);
        const take = clampTake(args.take ?? undefined);
        if (take === 0) return { items: [], totalItems: await countRows(qb) };
        qb.select('u.*');
        applyListSort(CUSTOMER_TOTAL_LIST, qb, args.sort ?? undefined);
        const page = await pageWithTotal<CustomerRow>(qb, clampSkip(args.skip ?? undefined), take);
        return {
            totalItems: page.totalItems,
            items: await this.detail(ctx, base, period, page.items),
        };
    }

    // The totals of named customers (a page of a plan); a customer with no part the caller sees is left out.
    async forCustomers(
        ctx: RequestContext,
        period: CustomerTotalPeriod,
        counterpartyIds: readonly number[],
    ): Promise<CustomerTotalDto[]> {
        if (counterpartyIds.length > MAX_TOTAL_IDS) {
            throw new UserInputError(`At most ${MAX_TOTAL_IDS} customers at once`);
        }
        const base = await this.scopes.base(ctx, period);
        if (counterpartyIds.length === 0) return [];
        const qb = this.customers(ctx, base)
            .andWhere('u."counterpartyId" IN (:...ctOnly)', { ctOnly: counterpartyIds })
            .select('u.*');
        const rows = await getRawManyBounded<CustomerRow>(qb, MAX_TOTAL_IDS);
        return this.detail(ctx, base, period, rows);
    }

    private customers(ctx: RequestContext, base: TotalQueryBase) {
        const ctes = customerTotalCtes(base.visibility, base.team !== null);
        return this.scopes.from(ctx, ctes, customerRows(), base.params);
    }

    private async detail(
        ctx: RequestContext,
        base: TotalQueryBase,
        period: CustomerTotalPeriod,
        rows: readonly CustomerRow[],
    ): Promise<CustomerTotalDto[]> {
        if (rows.length === 0) return [];
        const params = { ...base.params, ctIds: rows.map(row => row.counterpartyId) };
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
            counterpartyId: String(row.counterpartyId),
            counterpartyName: row.counterpartyName,
            total: amount(row.total),
            primaryAmount: amount(row.primaryAmount),
            productAmount: amount(row.productAmount),
            missingPrimary: row.missingPrimary,
            missingProduct: row.missingProduct,
            draftOnly: row.draftOnly,
            notAdded: row.notAdded,
            otherTerritory: row.otherTerritory,
            ...customerParts(
                period,
                plans.filter(p => p.counterpartyId === row.counterpartyId),
                memberships.filter(m => m.counterpartyId === row.counterpartyId),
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
