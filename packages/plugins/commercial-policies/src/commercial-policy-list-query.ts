import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    normalizeDocumentNumber,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

const V = '"version"';
// No join: a join would turn take/skip into a distinct subquery that cannot sort by these expressions.
const NUMBER = `(SELECT p."number" FROM "commercial_policy" p WHERE p."id" = ${V}."policyId")`;

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: NUMBER, normalize: normalizeDocumentNumber },
    name: { kind: 'string', sql: `${V}."name"` },
    status: { kind: 'string', sql: `${V}."status"` },
    validFrom: { kind: 'date', sql: `${V}."validFrom"` },
    validTo: { kind: 'date', sql: `${V}."validTo"` },
    precedence: { kind: 'number', sql: `${V}."precedence"` },
    version: { kind: 'number', sql: `${V}."version"` },
};

export const POLICY_NUMBER_SQL = NUMBER;

export const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: Object.keys(FIELDS),
    paramPrefix: 'policyFilter',
    defaultSql: `${V}."createdAt"`,
    tiebreakerSql: `${V}."id"`,
    allowOr: false,
    limits: { maxConditions: 10, maxValues: 100, maxTextLength: 200 },
};

export function applyPolicyFilter<T extends object>(
    qb: SelectQueryBuilder<T>,
    filter: ListFilter | undefined,
): void {
    applyFilter(CONFIG, qb, filter);
}

export function applyPolicySort<T extends object>(
    qb: SelectQueryBuilder<T>,
    sort: ListSort | undefined,
): void {
    applySort(CONFIG, qb, sort);
}
