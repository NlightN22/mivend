import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import type { Contract } from './entities/contract.entity';

const TEXT = ['eq', 'notEq', 'contains', 'notContains', 'in', 'notIn'] as const;
const CHOICE = ['eq', 'notEq', 'in', 'notIn'] as const;

export const EXPIRING_ALIAS = 'k';

const NAME_SQL = `lower((SELECT COALESCE(NULLIF(c."shortName", ''), c."legalName") FROM counterparty c
    WHERE c.id::text = k."counterpartyId" LIMIT 1))`;

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: 'k."number"', operators: TEXT },
    name: {
        kind: 'string',
        sql: 'lower(k."name")',
        normalize: v => v.toLowerCase(),
        operators: TEXT,
    },
    counterpartyId: { kind: 'string', sql: 'k."counterpartyId"', operators: CHOICE },
    counterpartyName: {
        kind: 'string',
        sql: NAME_SQL,
        normalize: v => v.toLowerCase(),
        operators: TEXT,
    },
    organizationId: { kind: 'string', sql: 'k."organizationId"', operators: CHOICE },
    validTo: { kind: 'date', sql: 'k."validTo"' },
    contractType: { kind: 'string', sql: 'k."contractType"', operators: CHOICE },
};

const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['number', 'name', 'counterpartyName', 'validTo'],
    paramPrefix: 'expFilter',
    defaultSql: 'k."validTo"',
    tiebreakerSql: 'k."id"',
    limits: { maxConditions: 20, maxValues: 50, maxTextLength: 200 },
};

export function applyExpiringFilter(
    qb: SelectQueryBuilder<Contract>,
    filter: ListFilter | undefined,
): void {
    applyListFilter(CONFIG, qb, filter);
}

export function applyExpiringSort(
    qb: SelectQueryBuilder<Contract>,
    sort: ListSort | undefined,
): void {
    applyListSort(CONFIG, qb, sort);
}
