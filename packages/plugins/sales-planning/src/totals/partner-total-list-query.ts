import type { FieldSpec, ListQueryConfig } from 'shared';

const flag = (name: string): FieldSpec => ({ kind: 'boolean', sql: `u."${name}"` });

// The only fields a client may filter or sort by over the derived rows aliased "u".
export const PARTNER_TOTAL_LIST: ListQueryConfig = {
    fields: {
        partnerName: {
            kind: 'string',
            sql: 'u."partnerName"',
            containsAlsoSql: 'u."partnerNumber"',
        },
        total: { kind: 'number', sql: 'u."total"' },
        missingPrimary: flag('missingPrimary'),
        missingProduct: flag('missingProduct'),
        draftOnly: flag('draftOnly'),
        notAdded: flag('notAdded'),
        otherTerritory: flag('otherTerritory'),
    },
    sortable: ['partnerName', 'total'],
    paramPrefix: 'partnerTotal',
    defaultSql: 'u."total"',
    tiebreakerSql: 'u."partnerId"',
};
