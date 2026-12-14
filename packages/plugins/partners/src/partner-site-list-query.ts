import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
    partnerOwnerSql,
} from 'shared';
import { noLocationSql } from '@mivend/plugin-counterparty';

import { linkedPartnerSql } from './partner-linked-sql';
import type { VisibleCounterparties } from './partner-list-query';
import type { PartnerScope } from './types';

const TP = '"tp"';
const SCOPE_PARAM = 'siteScopeAdministratorIds';

// UNCONFIRMED is a filter value only: the row's defects stay the customer-use ones.
const DEFECTS_SQL = `array_remove(ARRAY[
    CASE WHEN btrim(${TP}."address") = '' THEN 'NO_ADDRESS' END,
    CASE WHEN ${noLocationSql(`${TP}.`)} THEN 'NO_LOCATION' END,
    CASE WHEN NOT ${TP}."isActive" THEN 'INACTIVE' END,
    CASE WHEN NOT ${TP}."locationConfirmed" THEN 'UNCONFIRMED' END
]::text[], NULL)`;

// The partners a site belongs to through its counterparty or a direct link, inside the caller's partner scope.
function sitePartnersSql(
    scope: PartnerScope,
    select: string,
    visible: VisibleCounterparties | null,
): string {
    const owned = scope.all
        ? ''
        : scope.linked
          ? ` AND ${linkedPartnerSql('"pp"."id"', visible)}`
          : ` AND ${partnerOwnerSql('"pp"."id"')} = ANY(:${SCOPE_PARAM})`;
    return `SELECT ${select} FROM "partner" "pp" WHERE "pp"."retiredIntoPartnerId" IS NULL${owned}
        AND (EXISTS (SELECT 1 FROM "partner_counterparty" "pc" WHERE "pc"."partnerId" = "pp"."id"
                AND "pc"."counterpartyId" = "c"."id" AND "pc"."validTo" IS NULL)
          OR EXISTS (SELECT 1 FROM "partner_site" "ps" WHERE "ps"."partnerId" = "pp"."id"
                AND "ps"."siteId" = ${TP}."id" AND "ps"."validTo" IS NULL))`;
}

// Inactive sites are listed only when the defect filter names them.
export function asksForInactive(filter: ListFilter | null | undefined): boolean {
    if (!filter) return false;
    const wanted = (filter.defects as { in?: unknown } | null | undefined)?.in;
    if (Array.isArray(wanted) && wanted.includes('INACTIVE')) return true;
    return [...(filter._and ?? []), ...(filter._or ?? [])].some(asksForInactive);
}

const fields = (
    scope: PartnerScope,
    visible: VisibleCounterparties | null,
): Record<string, FieldSpec> => ({
    number: { kind: 'string', sql: `${TP}."number"` },
    name: { kind: 'string', sql: `${TP}."name"` },
    address: { kind: 'string', sql: `${TP}."address"` },
    counterpartyName: {
        kind: 'string',
        sql: '"c"."shortName"',
        operators: ['contains', 'notContains', 'eq', 'notEq', 'in', 'notIn'],
        group: { sql: `NULLIF("c"."erpGroupLabel", '')` },
    },
    partnerId: {
        kind: 'string',
        sql: `ARRAY(${sitePartnersSql(scope, '"pp"."id"::text', visible)})`,
        array: true,
        operators: ['in', 'notIn'],
    },
    defects: { kind: 'string', sql: DEFECTS_SQL, array: true, operators: ['in', 'notIn'] },
    lastCheckedAt: { kind: 'date', sql: `${TP}."lastCheckedAt"` },
});

const configOf = (
    scope: PartnerScope,
    visible: VisibleCounterparties | null = null,
): ListQueryConfig => ({
    fields: fields(scope, visible),
    sortable: ['number', 'name', 'address', 'counterpartyName', 'lastCheckedAt'],
    paramPrefix: 'siteFilter',
    defaultSql: `${TP}."name"`,
    tiebreakerSql: `${TP}."id"`,
});

export function applySiteFilter<E extends object>(
    qb: SelectQueryBuilder<E>,
    filter: ListFilter | undefined,
    scope: PartnerScope,
    visible: VisibleCounterparties | null,
): void {
    qb.setParameter(SCOPE_PARAM, scope.administratorIds);
    if (visible) qb.setParameters(visible.params);
    applyFilter(configOf(scope, visible), qb, filter);
}

export function applySiteSort<E extends object>(
    qb: SelectQueryBuilder<E>,
    sort: ListSort | undefined,
    scope: PartnerScope,
): void {
    applySort(configOf(scope), qb, sort);
}
