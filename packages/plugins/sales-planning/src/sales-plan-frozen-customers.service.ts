import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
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

export interface FrozenCustomerDto {
    id: string;
    customerId: string | null;
    customerName: string | null;
    member: boolean;
    lineId: string | null;
    amount: number | null;
    proposalAmount: number | null;
}

const MEMBERSHIP = `CASE WHEN "m"."erpId" = ANY(:frozenMembers) THEN 'member' ELSE 'added' END`;

const config = (names: VisibleNames, sortName: string): ListQueryConfig => ({
    fields: {
        customer: { kind: 'string', sql: sortName, group: { sql: names.group } },
        membership: { kind: 'string', sql: MEMBERSHIP, operators: ['eq', 'notEq', 'in', 'notIn'] },
        amount: { kind: 'number', sql: '"l"."amount"' },
    },
    sortable: ['customer', 'amount'],
    paramPrefix: 'frozenCustomer',
    defaultSql: '"visibleName"',
    tiebreakerSql: '"m"."id"',
});

// One server page of the customers of a frozen composition with the caller's lines of one metric.
@Injectable()
export class SalesPlanFrozenCustomersService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scope: SalesPlanFrozenScopeService,
    ) {}

    async list(
        ctx: RequestContext,
        versionId: number,
        metric: string,
        options: FrozenListOptions | null | undefined,
    ): Promise<{ items: FrozenCustomerDto[]; totalItems: number }> {
        const view = await this.scope.view(ctx, versionId);
        if (!view || view.customers.length === 0) return { items: [], totalItems: 0 };
        const names = await this.scope.names(ctx);
        const lineIds = view.customerLines.filter(l => l.metric === metric).map(l => l.id);
        const qb = this.connection
            .getRepository(ctx, Counterparty)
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
                '"l"."subjectId" = "m"."erpId"',
            )
            .where('"m"."erpId" = ANY(:frozenCustomers)')
            .setParameters({
                ...names.params,
                frozenCustomers: view.customers,
                frozenMembers: view.members,
                frozenLines: lineIds,
            });
        const term = options?.search?.trim();
        if (term)
            qb.andWhere(`${names.name} ILIKE :frozenSearch`, { frozenSearch: likeTerm(term) });
        applyListFilter(config(names, names.name), qb, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        qb.select('"m"."erpId"', 'erpId')
            .addSelect(names.id, 'customerId')
            .addSelect(names.name, 'visibleName')
            .addSelect(MEMBERSHIP, 'membership')
            .addSelect('"l"."lineId"', 'lineId')
            .addSelect('"l"."amount"', 'amount')
            .addSelect('"l"."proposal"', 'proposal');
        applyListSort(
            { ...config(names, '"visibleName"') },
            qb,
            options?.sort ?? { customer: 'ASC' },
        );
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<Record<string, string | number | null>>();
        const money = (value: string | number | null): number | null =>
            value === null ? null : Number(value);
        return {
            totalItems,
            items: rows.map(row => ({
                id: String(row.erpId),
                customerId: row.customerId === null ? null : String(row.customerId),
                customerName: row.visibleName === null ? null : String(row.visibleName),
                member: row.membership === 'member',
                lineId: row.lineId === null ? null : String(row.lineId),
                amount: money(row.amount),
                proposalAmount: money(row.proposal),
            })),
        };
    }
}
