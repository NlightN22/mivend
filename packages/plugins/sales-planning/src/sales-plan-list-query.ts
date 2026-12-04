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
import type { PlanScope } from './sales-plan-scope.service';

export const PLAN = '"p"';
export const VERSION = '"v"';
export const DEPARTMENT = '"d"';

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: `${PLAN}."number"` },
    department: { kind: 'string', sql: `${DEPARTMENT}."name"` },
    departmentErpId: { kind: 'string', sql: `NULLIF(${PLAN}."departmentErpId", '')` },
    territoryId: {
        kind: 'string',
        sql: `${PLAN}."territoryId"::text`,
        operators: ['eq', 'in'],
    },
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

// Mirrors readsWholePlan in SQL: the owner is matched only on plans the caller reads whole, as the DTO shows it.
export function ownerSql(scope: PlanScope): { sql: string; params: Record<string, unknown> } {
    if (scope.kind === 'all')
        return { sql: `NULLIF(${PLAN}."ownerAdministratorId", '')`, params: {} };
    const whole: string[] = [];
    const params: Record<string, unknown> = {};
    if (scope.administratorId !== null) {
        whole.push(`${PLAN}."ownerAdministratorId" = :planOwnerSelf`);
        params.planOwnerSelf = scope.administratorId;
    }
    const above = (scope.departmentErpIds ?? []).filter(id => id !== scope.rootDepartmentErpId);
    if (scope.kind === 'department' && above.length > 0) {
        whole.push(`${PLAN}."departmentErpId" IN (:...planOwnerAbove)`);
        params.planOwnerAbove = above;
    }
    if (whole.length === 0) return { sql: 'NULL', params };
    return {
        sql: `CASE WHEN ${whole.join(' OR ')} THEN NULLIF(${PLAN}."ownerAdministratorId", '') END`,
        params,
    };
}

export const configFor = (ownerColumn: string): ListQueryConfig => ({
    fields: { ...FIELDS, departmentManagerId: { kind: 'string', sql: ownerColumn } },
    sortable: ['number', 'department', 'status', 'periodStart', 'createdAt'],
    paramPrefix: 'planFilter',
    defaultSql: `${PLAN}."periodStart"`,
    tiebreakerSql: `${PLAN}."id"`,
});

const SORT_CONFIG = configFor('NULL');

export function applyPlanFilter(
    qb: SelectQueryBuilder<SalesPlan>,
    filter: ListFilter | undefined,
    scope: PlanScope,
): void {
    const owner = ownerSql(scope);
    qb.setParameters(owner.params);
    applyFilter(configFor(owner.sql), qb, filter);
}

export function applyPlanSort(qb: SelectQueryBuilder<SalesPlan>, sort: ListSort | undefined): void {
    applySort(SORT_CONFIG, qb, sort);
}
