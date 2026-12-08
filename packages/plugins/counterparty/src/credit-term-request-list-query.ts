import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import type { CreditTermRequest } from './entities/credit-term-request.entity';

const TEXT = ['eq', 'notEq', 'contains', 'notContains', 'in', 'notIn'] as const;
const CHOICE = ['eq', 'notEq', 'in', 'notIn'] as const;
const NUMBER = ['eq', 'gt', 'gte', 'lt', 'lte', 'between'] as const;

const NAME_SQL = `lower((SELECT COALESCE(NULLIF(c."shortName", ''), c."legalName") FROM counterparty c
    WHERE c."erpId" = r."counterpartyErpId" LIMIT 1))`;

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: 'r."number"', operators: TEXT },
    status: { kind: 'string', sql: 'r."status"', operators: CHOICE },
    counterpartyErpId: { kind: 'string', sql: 'r."counterpartyErpId"', operators: CHOICE },
    counterpartyName: {
        kind: 'string',
        sql: NAME_SQL,
        normalize: v => v.toLowerCase(),
        operators: TEXT,
    },
    initiatorErpId: { kind: 'string', sql: 'r."initiatorErpId"', operators: CHOICE },
    requestedExtraDays: {
        kind: 'number',
        sql: `(r."payload"->>'requestedExtraDays')::int`,
        operators: NUMBER,
    },
    createdAt: { kind: 'date', sql: 'r."createdAt"' },
    decidedAt: { kind: 'date', sql: 'r."decidedAt"' },
};

const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: [
        'number',
        'status',
        'counterpartyName',
        'requestedExtraDays',
        'createdAt',
        'decidedAt',
    ],
    paramPrefix: 'termFilter',
    defaultSql: 'r."createdAt"',
    tiebreakerSql: 'r."id"',
    limits: { maxConditions: 20, maxValues: 50, maxTextLength: 200 },
};

export function applyCreditTermFilter(
    qb: SelectQueryBuilder<CreditTermRequest>,
    filter: ListFilter | undefined,
): void {
    applyListFilter(CONFIG, qb, filter);
}

export function applyCreditTermSort(
    qb: SelectQueryBuilder<CreditTermRequest>,
    sort: ListSort | undefined,
): void {
    applyListSort(CONFIG, qb, sort);
}

export const CREDIT_TERM_ALIAS = 'r';
