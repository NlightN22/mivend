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

const S = '"scope"';

const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: `${S}."number"`, normalize: normalizeDocumentNumber },
    name: { kind: 'string', sql: `${S}."name"` },
    status: { kind: 'string', sql: `${S}."status"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    createdAt: { kind: 'date', sql: `${S}."createdAt"` },
};

export const PRODUCT_SCOPE_LIST: ListQueryConfig = {
    fields: FIELDS,
    sortable: Object.keys(FIELDS),
    paramPrefix: 'productScopeFilter',
    defaultSql: `${S}."createdAt"`,
    tiebreakerSql: `${S}."id"`,
    allowOr: false,
    limits: { maxConditions: 10, maxValues: 100, maxTextLength: 200 },
};

export function applyProductScopeFilter<T extends object>(
    qb: SelectQueryBuilder<T>,
    filter: ListFilter | undefined,
): void {
    applyFilter(PRODUCT_SCOPE_LIST, qb, filter);
}

export function applyProductScopeSort<T extends object>(
    qb: SelectQueryBuilder<T>,
    sort: ListSort | undefined,
): void {
    applySort(PRODUCT_SCOPE_LIST, qb, sort);
}
