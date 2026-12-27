import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { Counterparty, type CounterpartyService } from '@mivend/plugin-counterparty';
import type { SelectQueryBuilder } from 'typeorm';
import { derivedMembershipSql, getRawManyBounded } from 'shared';

import type { PartnerMemberCounterpartyDto } from './partner-territory-types';

export const COUNTERPARTIES_PER_MEMBER = 20;

export interface BehindWhen {
    mode: 'on' | 'notEnded' | 'any';
    day: string;
}

export interface CounterpartyVisibility {
    // SQL predicate on the given counterparty alias; the parameters are shared by every use.
    expr: (alias: string) => string;
    params: Record<string, unknown>;
}

export interface BehindResult {
    visibleCount: number;
    hiddenCount: number;
    items: PartnerMemberCounterpartyDto[];
}

const CONDITION: Record<BehindWhen['mode'], string> = {
    on: 'AND x."validFrom" <= :behindDay::date AND (x."validTo" IS NULL OR x."validTo" > :behindDay::date)',
    notEnded: 'AND (x."validTo" IS NULL OR x."validTo" > :behindDay::date)',
    any: '',
};

// Counterparty details follow the counterparty right and scope, never the partner scope.
export async function counterpartyVisibility(
    counterparties: CounterpartyService,
    ctx: RequestContext,
): Promise<CounterpartyVisibility> {
    if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission])) {
        return { expr: () => 'FALSE', params: {} };
    }
    const ids = await counterparties.visibleIdsSql(ctx, true);
    if (!ids) return { expr: () => 'TRUE', params: {} };
    return { expr: alias => `CAST("${alias}"."id" AS text) IN (${ids.sql})`, params: ids.params };
}

interface CountRow {
    memberId: number;
    total: string;
    visible: string;
}

interface ItemRow {
    memberId: number;
    id: number;
    erpId: string;
    name: string;
    inn: string | null;
}

// Counterparties linked to each member's partner during the member's period: the counts and the first visible ones by name.
export async function counterpartiesBehind(
    connection: TransactionalConnection,
    ctx: RequestContext,
    memberIds: number[],
    when: BehindWhen,
    visibility: CounterpartyVisibility,
): Promise<Map<string, BehindResult>> {
    const result = new Map<string, BehindResult>();
    if (memberIds.length === 0) return result;
    const base = (): SelectQueryBuilder<Counterparty> =>
        baseQuery(connection, ctx, memberIds, when, visibility);
    const counts = await getRawManyBounded<CountRow>(
        base()
            .select('"d"."memberId"', 'memberId')
            .addSelect('COUNT(*)', 'total')
            .addSelect(`COUNT(*) FILTER (WHERE ${visibility.expr('c')})`, 'visible')
            .groupBy('"d"."memberId"'),
        memberIds.length,
    );
    for (const row of counts) {
        const visible = Number(row.visible);
        result.set(String(row.memberId), {
            visibleCount: visible,
            hiddenCount: Number(row.total) - visible,
            items: [],
        });
    }
    const ranked = base()
        .select('"d"."memberId"', 'memberId')
        .addSelect('"c"."id"', 'id')
        .addSelect('"c"."erpId"', 'erpId')
        .addSelect('"c"."shortName"', 'name')
        .addSelect('"c"."inn"', 'inn')
        .addSelect(
            'ROW_NUMBER() OVER (PARTITION BY "d"."memberId" ORDER BY "c"."shortName", "c"."id")',
            'rn',
        )
        .andWhere(visibility.expr('c'));
    const items = await getRawManyBounded<ItemRow>(
        connection
            .getRepository(ctx, Counterparty)
            .manager.createQueryBuilder()
            .select('"r".*')
            .from(`(${ranked.getQuery()})`, 'r')
            .where(`"r"."rn" <= ${COUNTERPARTIES_PER_MEMBER}`)
            .orderBy('"r"."memberId"')
            .addOrderBy('"r"."name"')
            .addOrderBy('"r"."id"')
            .setParameters(ranked.getParameters()),
        memberIds.length * COUNTERPARTIES_PER_MEMBER,
    );
    for (const row of items) {
        result.get(String(row.memberId))?.items.push({
            id: String(row.id),
            erpId: row.erpId,
            name: row.name,
            inn: row.inn,
        });
    }
    return result;
}

function baseQuery(
    connection: TransactionalConnection,
    ctx: RequestContext,
    memberIds: number[],
    when: BehindWhen,
    visibility: CounterpartyVisibility,
): SelectQueryBuilder<Counterparty> {
    return connection
        .getRepository(ctx, Counterparty)
        .createQueryBuilder('c')
        .innerJoin(
            `(SELECT DISTINCT x."memberId", x."counterpartyId" FROM (${derivedMembershipSql()}) x
              WHERE x."memberId" IN (:...behindMembers) ${CONDITION[when.mode]})`,
            'd',
            '"d"."counterpartyId" = "c"."id"',
        )
        .setParameters({ behindMembers: memberIds, behindDay: when.day, ...visibility.params });
}
