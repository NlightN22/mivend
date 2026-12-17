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

import { partnerGroupIdsSql } from './partner-defect-columns-sql';
import { creditUsedSql, openTerritoryIdsSql, turnover12mSql } from './partner-list-figures-sql';
import type { Partner } from './entities/partner.entity';

const P = '"p"';
const OPEN_LINK = `"l"."partnerId" = ${P}."id" AND "l"."validTo" IS NULL`;

export interface VisibleCounterparties {
    sql: string;
    params: Record<string, unknown>;
}

// The only fields a client may filter or sort by; the key is the GraphQL field name.
export const partnerListFields = (
    visible: VisibleCounterparties | null,
    limited = false,
): Record<string, FieldSpec> => ({
    number: { kind: 'string', sql: `${P}."number"` },
    name: { kind: 'string', sql: `${P}."name"` },
    status: { kind: 'string', sql: `${P}."status"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    reviewReason: {
        kind: 'string',
        // A linked caller must not learn partner-wide facts through a filter either.
        sql: limited ? 'NULL::text' : `${P}."reviewReason"`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    lifecycleState: {
        kind: 'string',
        sql: limited
            ? 'NULL::text'
            : `(SELECT "ls"."state" FROM "partner_lifecycle_state" "ls" WHERE "ls"."partnerId" = ${P}."id")`,
        operators: ['eq', 'notEq', 'in', 'notIn', 'isNull', 'notNull'],
    },
    responsibleId: {
        kind: 'string',
        sql: limited ? 'NULL::text' : partnerOwnerSql(`${P}."id"`),
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    inn: {
        kind: 'string',
        sql: `(SELECT string_agg("c"."inn", ' ') FROM "partner_counterparty" "l"
            JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId" WHERE ${OPEN_LINK}${seen(visible)})`,
        operators: ['contains'],
    },
    counterpartyName: {
        kind: 'string',
        sql: `(SELECT string_agg("c"."shortName", ' ') FROM "partner_counterparty" "l"
            JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId" WHERE ${OPEN_LINK}${seen(visible)})`,
        operators: ['contains'],
        group: { sql: partnerGroupIdsSql(`${OPEN_LINK}${seen(visible)}`), array: true },
    },
    createdAt: { kind: 'date', sql: `${P}."createdAt"` },
    creditLimitAmount: {
        kind: 'number',
        sql: limited ? 'NULL::numeric' : `${P}."creditLimitAmount"`,
    },
    creditUsedMinor: {
        kind: 'number',
        sql: limited ? 'NULL::numeric' : creditUsedSql(`${P}."id"`, visible),
    },
    turnover12mMinor: {
        kind: 'number',
        sql: limited ? 'NULL::numeric' : turnover12mSql(`${P}."id"`, visible),
    },
    territoryId: {
        kind: 'string',
        sql: limited ? 'ARRAY[]::text[]' : openTerritoryIdsSql(`${P}."id"`),
        array: true,
        operators: ['in', 'notIn'],
    },
});

// Filtering on a counterparty the caller cannot see would reveal it, so those rows never match.
const seen = (visible: VisibleCounterparties | null): string =>
    visible ? ` AND "c"."id"::text IN (${visible.sql})` : '';

const configOf = (visible: VisibleCounterparties | null, limited = false): ListQueryConfig => ({
    fields: partnerListFields(visible, limited),
    sortable: [
        'number',
        'name',
        'status',
        'createdAt',
        'creditLimitAmount',
        'creditUsedMinor',
        'turnover12mMinor',
    ],
    paramPrefix: 'partnerFilter',
    defaultSql: `${P}."name"`,
    tiebreakerSql: `${P}."id"`,
});

export const PARTNER_LIST_CONFIG: ListQueryConfig = configOf(null);

export function applyPartnerFilter(
    qb: SelectQueryBuilder<Partner>,
    filter: ListFilter | undefined,
    visible: VisibleCounterparties | null,
    limited = false,
): void {
    if (visible) qb.setParameters(visible.params);
    applyFilter(configOf(visible, limited), qb, filter);
}

export function applyPartnerSort(
    qb: SelectQueryBuilder<Partner>,
    sort: ListSort | undefined,
    visible: VisibleCounterparties | null = null,
    limited = false,
): void {
    if (visible) qb.setParameters(visible.params);
    applySort(configOf(visible, limited), qb, sort);
}
