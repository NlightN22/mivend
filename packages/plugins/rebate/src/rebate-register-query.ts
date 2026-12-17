import {
    listFilterClause,
    listSortSql,
    normalizeDocumentNumber,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
    partnerOwnerSql,
    partnerPrimaryTerritoryIdsSql,
    ownershipClause,
} from 'shared';

import { agreementBrandIdsSql, agreementWholeAssortmentSql } from './rebate-register-brand-sql';
import { SOURCE_NUMBER } from './rebate-settlement-source';

export interface RegisterListInput {
    skip?: number | null;
    take?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
    ownership?: string | null;
}

const SELECT_OPERATORS = ['eq', 'notEq', 'in', 'notIn'] as const;
const NUMBER_OPERATORS = ['eq', 'notEq', 'contains', 'notContains'] as const;
const select = (sql: string): FieldSpec => ({ kind: 'string', sql, operators: SELECT_OPERATORS });
const documentNumber = (sql: string): FieldSpec => ({
    kind: 'string',
    sql,
    normalize: normalizeDocumentNumber,
    operators: NUMBER_OPERATORS,
});

const A = '"a"';
const P = '"p"';
const S = '"st"';

const PARTNER_NAME: FieldSpec = {
    kind: 'string',
    sql: `${P}."name"`,
    operators: ['contains', 'notContains'],
};
const PARTNER_ID = select(`${P}."id"::text`);

const PARTNER_OWNER = `${partnerOwnerSql(`${P}."id"`)}::text`;

const AGREEMENT_FIELDS: Record<string, FieldSpec> = {
    number: documentNumber(`${A}."number"`),
    partnerName: PARTNER_NAME,
    partnerId: PARTNER_ID,
    responsibleId: select(partnerOwnerSql(`${P}."id"`)),
    territory: {
        kind: 'string',
        sql: partnerPrimaryTerritoryIdsSql(`${P}."id"`),
        array: true,
        operators: ['in', 'notIn'],
    },
    brand: {
        kind: 'string',
        sql: agreementBrandIdsSql(A),
        array: true,
        wildcardSql: agreementWholeAssortmentSql(A),
        operators: ['in', 'notIn'],
    },
    status: select(`${A}."status"`),
    currency: select(`${A}."currency"`),
    settlementInterval: select(`${A}."settlementInterval"`),
    periodFrom: { kind: 'date', sql: `${A}."periodFrom"` },
    periodTo: { kind: 'date', sql: `${A}."periodTo"` },
};

const SETTLEMENT_FIELDS: Record<string, FieldSpec> = {
    number: documentNumber(`${S}."number"`),
    sourceNumber: documentNumber(SOURCE_NUMBER),
    partnerName: PARTNER_NAME,
    partnerId: PARTNER_ID,
    status: select(`${S}."status"`),
    kind: select(`${S}."kind"`),
    erpTransferStatus: select(`${S}."erpTransferStatus"`),
    periodFrom: { kind: 'date', sql: `${S}."periodFrom"` },
    periodTo: { kind: 'date', sql: `${S}."periodTo"` },
    factBase: { kind: 'number', sql: `${S}."factBase"` },
    amount: { kind: 'number', sql: `(${S}."amount" + ${S}."adjustmentAmount")` },
};

const LIMITS = { maxConditions: 20, maxValues: 100, maxTextLength: 200 };

export const REGISTER_OWNER_SQL = PARTNER_OWNER;

export const AGREEMENT_CONFIG: ListQueryConfig = {
    fields: AGREEMENT_FIELDS,
    sortable: ['number', 'partnerName', 'status', 'periodFrom', 'periodTo'],
    paramPrefix: 'rbaf',
    defaultSql: `${A}."id"`,
    tiebreakerSql: `${A}."id"`,
    allowOr: false,
    limits: LIMITS,
};

export const SETTLEMENT_CONFIG: ListQueryConfig = {
    fields: SETTLEMENT_FIELDS,
    sortable: ['number', 'periodTo', 'factBase', 'amount', 'status'],
    paramPrefix: 'rbsf',
    defaultSql: `${S}."periodTo"`,
    tiebreakerSql: `${S}."id"`,
    allowOr: false,
    limits: LIMITS,
};

export interface BuiltList {
    where: string;
    orderBy: string;
    values: unknown[];
}

// The engine binds `:name`; the raw runner wants `$n`. The owners of the registry switch are ANDed to the user's filter.
export function buildList(
    config: ListQueryConfig,
    input: RegisterListInput,
    ownerIds: string[] | null = null,
): BuiltList {
    const clauses = [
        listFilterClause(config, input.filter ?? undefined),
        ownershipClause(REGISTER_OWNER_SQL, ownerIds),
    ].filter(clause => clause !== null);
    const values: unknown[] = [];
    const position = new Map<string, number>();
    const where = clauses.map(clause =>
        clause.sql.replace(/(?<!:):([a-z]+\d+)/g, (_all, name: string) => {
            let index = position.get(name);
            if (index === undefined) {
                values.push(clause.params[name]);
                index = values.length;
                position.set(name, index);
            }
            return `$${index}`;
        }),
    );
    return {
        where: where.length ? where.map(sql => `(${sql})`).join(' AND ') : 'true',
        orderBy: listSortSql(config, input.sort ?? undefined),
        values,
    };
}
