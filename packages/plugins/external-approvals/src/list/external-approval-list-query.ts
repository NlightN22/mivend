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

export type ExternalApprovalFilter = ListFilter;
export type ExternalApprovalSort = ListSort;

const R = '"r"';

// Fixed SQL over the derived union (orders and plan parts); the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    type: { kind: 'string', sql: `${R}."type"` },
    documentId: { kind: 'string', sql: `${R}."documentId"` },
    documentNumber: {
        kind: 'string',
        sql: `${R}."documentNumber"`,
        normalize: normalizeDocumentNumber,
    },
    subject: { kind: 'string', sql: `${R}."subject"` },
    createdAt: { kind: 'date', sql: `${R}."createdAt"` },
    state: { kind: 'string', sql: `${R}."state"` },
    approvalId: { kind: 'string', sql: `${R}."approvalId"` },
};

export const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['type', 'documentNumber', 'subject', 'createdAt', 'state'],
    paramPrefix: 'extApprovalFilter',
    defaultSql: `${R}."createdAt"`,
    tiebreakerSql: `${R}."uuid"`,
};

export function applyListFilter<E extends object>(
    qb: SelectQueryBuilder<E>,
    filter: ExternalApprovalFilter | undefined,
): void {
    applyFilter(CONFIG, qb, filter);
}

export function applyListSort<E extends object>(
    qb: SelectQueryBuilder<E>,
    sort: ExternalApprovalSort | undefined,
): void {
    applySort(CONFIG, qb, sort);
}
