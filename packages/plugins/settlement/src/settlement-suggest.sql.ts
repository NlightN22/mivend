import type { SuggestSpec } from 'shared';

import { customerVisibleSql } from './settlement-visibility';

const CUSTOMER_CONTRACT_OF = (entry: string): string => `${entry}."contractId" IN (
    SELECT "sk"."id"::text FROM "contract" "sk"
    WHERE "sk"."counterpartyId" = ${entry}."counterpartyId" AND "sk"."isCustomerContract" IS TRUE)`;
const DOCUMENT_JOINS = `JOIN "settlement_document" "sd" ON "sd"."id" = "se"."documentId" AND NOT "sd"."isDeleted"
    LEFT JOIN "settlement_document_type" "st" ON "st"."documentType" = "sd"."documentType" AND NOT "st"."isDeleted"`;

// A scalar subselect, not EXISTS: the planner would flatten EXISTS into a hash join over every entry.
const HAS_LISTABLE_ENTRY = (
    entryMatch: string,
): string => `(SELECT 1 FROM "settlement_document_entry" "se"
    ${DOCUMENT_JOINS} WHERE ${entryMatch} AND ${customerVisibleSql('sd', 'st')} LIMIT 1) IS NOT NULL`;

// Outer aliases: "cp" counterparty, "d" document (joined to its entry "e" and type "st").
export const SUGGEST_CUSTOMER: SuggestSpec = {
    valueSql: '"cp"."shortName"',
    whereSql: HAS_LISTABLE_ENTRY(`"se"."counterpartyId" = "cp"."id"::text
        AND ${CUSTOMER_CONTRACT_OF('"se"')}`),
};

// Outer alias "k": contract. The caller's counterparty scope is added by the service.
export const SUGGEST_CONTRACT: SuggestSpec = {
    valueSql: '"k"."name"',
    repeats: true,
    searchKeySql: '"k"."searchKey"',
    whereSql: '"k"."name" IS NOT NULL AND "k"."isCustomerContract" IS TRUE',
};

export const SUGGEST_NUMBER: SuggestSpec = {
    valueSql: '"d"."number"',
    repeats: true,
    whereSql: `NOT "d"."isDeleted" AND ${customerVisibleSql('d', 'st')} AND ${CUSTOMER_CONTRACT_OF('"e"')}`,
};
