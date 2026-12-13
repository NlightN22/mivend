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
        outsidePartners: { kind: 'number', sql: 'u."outsidePartners"' },
        outsidePairs: { kind: 'number', sql: 'u."outsidePairs"' },
    },
    sortable: ['territoryName', 'members', 'outsidePartners', 'outsidePairs'],
    paramPrefix: 'planTerritory',
    defaultSql: 'u."members"',
    tiebreakerSql: 'u."territoryId"',
};

export const PARTNER_LIST: ListQueryConfig = {
    fields: {
        ...SHARED_FIELDS,
        partnerName: {
            kind: 'string',
            sql: 'u."partnerName"',
            containsAlsoSql: 'u."partnerNumber"',
        },
        since: { kind: 'date', sql: 'u."since"::date' },
        outsidePairs: { kind: 'number', sql: 'u."outsidePairs"' },
    },
    sortable: ['partnerName', 'territoryName', 'since', 'outsidePairs'],
    paramPrefix: 'planPartner',
    defaultSql: 'u."since"',
    tiebreakerSql: '(u."territoryId"::bigint * 4294967296 + u."rowKey")',
};
