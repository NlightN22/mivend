import type { FieldSpec, ListQueryConfig } from 'shared';

const CHOICE = ['eq', 'notEq', 'in', 'notIn'];

const SHARED_FIELDS: Record<string, FieldSpec> = {
    territoryName: { kind: 'string', sql: 'u."territoryName"' },
    channelId: { kind: 'string', sql: 'u."channelId"::text', operators: CHOICE },
};

// The only fields a client may filter or sort by over the derived rows aliased "u".
export const TERRITORY_LIST: ListQueryConfig = {
    fields: {
        ...SHARED_FIELDS,
        planState: { kind: 'string', sql: 'u."planState"', operators: CHOICE },
        assignee: { kind: 'string', sql: 'u."assignee"', operators: CHOICE },
        members: { kind: 'number', sql: 'u."members"' },
        outsideCustomers: { kind: 'number', sql: 'u."outsideCustomers"' },
        outsidePairs: { kind: 'number', sql: 'u."outsidePairs"' },
    },
    sortable: ['territoryName', 'members', 'outsideCustomers', 'outsidePairs'],
    paramPrefix: 'planTerritory',
    defaultSql: 'u."members"',
    tiebreakerSql: 'u."territoryId"',
};

export const CUSTOMER_LIST: ListQueryConfig = {
    fields: {
        ...SHARED_FIELDS,
        counterpartyName: {
            kind: 'string',
            sql: 'u."counterpartyName"',
            containsAlsoSql: 'u."counterpartyErpId"',
        },
        since: { kind: 'date', sql: 'u."since"::date' },
        outsidePairs: { kind: 'number', sql: 'u."outsidePairs"' },
    },
    sortable: ['counterpartyName', 'territoryName', 'since', 'outsidePairs'],
    paramPrefix: 'planCustomer',
    defaultSql: 'u."since"',
    tiebreakerSql: '(u."territoryId"::bigint * 4294967296 + u."counterpartyId")',
};
