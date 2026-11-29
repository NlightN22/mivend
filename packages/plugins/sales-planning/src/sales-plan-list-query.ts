import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import type { SalesPlan } from './entities/sales-plan.entity';

export const PLAN = '"p"';
export const VERSION = '"v"';
export const DEPARTMENT = '"d"';

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: `${PLAN}."number"` },
    department: { kind: 'string', sql: `${DEPARTMENT}."name"` },
    departmentErpId: { kind: 'string', sql: `NULLIF(${PLAN}."departmentErpId", '')` },
    departmentManagerId: { kind: 'string', sql: `NULLIF(${PLAN}."ownerAdministratorId", '')` },
    status: {
        kind: 'string',
        sql: `${VERSION}."status"`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    basis: { kind: 'string', sql: `${VERSION}."basis"`, operators: ['eq', 'notEq'] },
    periodStart: { kind: 'date', sql: `${PLAN}."periodStart"` },
    periodEnd: { kind: 'date', sql: `${PLAN}."periodEnd"` },
    createdAt: { kind: 'date', sql: `${PLAN}."createdAt"` },
};

const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['number', 'department', 'status', 'periodStart', 'createdAt'],
    paramPrefix: 'planFilter',
    defaultSql: `${PLAN}."periodStart"`,
    tiebreakerSql: `${PLAN}."id"`,
};

export function applyPlanFilter(
    qb: SelectQueryBuilder<SalesPlan>,
    filter: ListFilter | undefined,
): void {
    applyFilter(CONFIG, qb, filter);
}

export function applyPlanSort(qb: SelectQueryBuilder<SalesPlan>, sort: ListSort | undefined): void {
    applySort(CONFIG, qb, sort);
}
