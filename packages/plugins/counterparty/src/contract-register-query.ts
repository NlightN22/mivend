import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import { SCAN_KIND, VERIFIED_SIGNED_COPY_SQL } from './contract-file/contract-file-sql';
import type { Contract } from './entities/contract.entity';

const TEXT = ['eq', 'notEq', 'contains', 'notContains', 'in', 'notIn'] as const;
const CHOICE = ['eq', 'notEq', 'in', 'notIn'] as const;
const NUMBER = ['eq', 'gt', 'gte', 'lt', 'lte', 'between'] as const;

export const REGISTER_ALIAS = 'k';

const lowered = (sql: string): FieldSpec => ({
    kind: 'string',
    sql: `lower(NULLIF(${sql}, ''))`,
    normalize: v => v.toLowerCase(),
    operators: TEXT,
});
const choice = (sql: string): FieldSpec => ({ kind: 'string', sql, operators: CHOICE });

const COUNTERPARTY_NAME_SQL = `lower(COALESCE(NULLIF(c."shortName", ''), c."legalName"))`;
const MANAGER_SQL = 'c."managerErpId"';
const MANAGER_NAME_SQL = `lower((SELECT eu."fullName" FROM erp_user eu WHERE eu."erpId" = ${MANAGER_SQL} LIMIT 1))`;
export const SCAN_PRESENT_SQL = `EXISTS (SELECT 1 FROM contract_file sf
    WHERE sf."contractId" = k.id AND sf.kind = '${SCAN_KIND}')`;
// The settled balance of the contract: rows keyed by contract id, else (no id) by ERP id; the pre-aggregates are joined once.
export const DEBT_BY_ID_ALIAS = 'dbi';
export const DEBT_BY_ERP_ALIAS = 'dbe';
export const DEBT_SQL = `(COALESCE(${DEBT_BY_ID_ALIAS}.bal, 0) + COALESCE(${DEBT_BY_ERP_ALIAS}.bal, 0))`;
export const DEBT_BY_ID_SQL = `SELECT b."contractId" AS cid, sum(b."closingBalance") AS bal FROM settlement_balance b
    WHERE NOT b."isDeleted" AND b."contractId" IS NOT NULL GROUP BY b."contractId"`;
export const DEBT_BY_ERP_SQL = `SELECT b."contractErpId" AS eid, sum(b."closingBalance") AS bal FROM settlement_balance b
    WHERE NOT b."isDeleted" AND b."contractId" IS NULL GROUP BY b."contractErpId"`;

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: lowered('k."number"'),
    name: lowered('k."name"'),
    counterpartyId: choice('k."counterpartyId"'),
    counterpartyName: { ...lowered(COUNTERPARTY_NAME_SQL), sql: COUNTERPARTY_NAME_SQL },
    managerErpId: { ...lowered(MANAGER_SQL), containsAlsoSql: MANAGER_NAME_SQL },
    organizationId: choice('k."organizationId"'),
    contractType: choice('k."contractType"'),
    contractKind: choice('k."contractKind"'),
    paymentKind: choice('k."paymentKind"'),
    currency: choice('k."currency"'),
    isActive: { kind: 'boolean', sql: 'k."isActive"', operators: ['eq'] },
    autoRenewal: { kind: 'boolean', sql: 'k."autoRenewal"', operators: ['eq'] },
    noTerm: { kind: 'boolean', sql: 'k."validTo" IS NULL', operators: ['eq'] },
    scanPresent: { kind: 'boolean', sql: SCAN_PRESENT_SQL, operators: ['eq'] },
    scanConfirmed: { kind: 'boolean', sql: VERIFIED_SIGNED_COPY_SQL('k.id'), operators: ['eq'] },
    contractDate: { kind: 'date', sql: 'k."contractDate"' },
    validFrom: { kind: 'date', sql: 'k."validFrom"' },
    validTo: { kind: 'date', sql: 'k."validTo"' },
    creditLimit: { kind: 'number', sql: 'k."creditLimit"', operators: NUMBER },
    debtDaysLimit: { kind: 'number', sql: 'k."debtDaysLimit"', operators: NUMBER },
    paymentDelayDays: { kind: 'number', sql: 'k."paymentDelayDays"', operators: NUMBER },
    debt: { kind: 'number', sql: DEBT_SQL, operators: NUMBER },
};

const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: [
        'number',
        'counterpartyName',
        'contractDate',
        'validFrom',
        'validTo',
        'creditLimit',
        'debtDaysLimit',
        'debt',
    ],
    paramPrefix: 'regFilter',
    defaultSql: 'k."contractDate"',
    tiebreakerSql: 'k."id"',
    limits: { maxConditions: 20, maxValues: 50, maxTextLength: 200 },
};

export function applyRegisterFilter(
    qb: SelectQueryBuilder<Contract>,
    filter: ListFilter | undefined,
): void {
    applyListFilter(CONFIG, qb, filter);
}

export function applyRegisterSort(
    qb: SelectQueryBuilder<Contract>,
    sort: ListSort | undefined,
): void {
    applyListSort(CONFIG, qb, sort);
}
