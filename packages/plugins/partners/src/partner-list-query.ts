import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import type { Partner } from './entities/partner.entity';

const P = '"p"';
const OPEN_LINK = `"l"."partnerId" = ${P}."id" AND "l"."validTo" IS NULL`;

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: `${P}."number"` },
    name: { kind: 'string', sql: `${P}."name"` },
    segment: { kind: 'string', sql: `${P}."segment"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    relationshipType: {
        kind: 'string',
        sql: `${P}."relationshipType"`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    defaultPriceType: {
        kind: 'string',
        sql: `${P}."defaultPriceType"`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    responsibleId: {
        kind: 'string',
        sql: `${P}."responsibleAdministratorId"`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    inn: {
        kind: 'string',
        sql: `(SELECT string_agg("c"."inn", ' ') FROM "partner_counterparty" "l"
            JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId" WHERE ${OPEN_LINK})`,
        operators: ['contains'],
    },
    counterpartyName: {
        kind: 'string',
        sql: `(SELECT string_agg("c"."shortName", ' ') FROM "partner_counterparty" "l"
            JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId" WHERE ${OPEN_LINK})`,
        operators: ['contains'],
    },
    createdAt: { kind: 'date', sql: `${P}."createdAt"` },
};

export const PARTNER_LIST_CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['number', 'name', 'segment', 'createdAt'],
    paramPrefix: 'partnerFilter',
    defaultSql: `${P}."name"`,
    tiebreakerSql: `${P}."id"`,
};

export function applyPartnerFilter(
    qb: SelectQueryBuilder<Partner>,
    filter: ListFilter | undefined,
): void {
    applyFilter(PARTNER_LIST_CONFIG, qb, filter);
}

export function applyPartnerSort(
    qb: SelectQueryBuilder<Partner>,
    sort: ListSort | undefined,
): void {
    applySort(PARTNER_LIST_CONFIG, qb, sort);
}
