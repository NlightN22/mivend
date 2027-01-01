import { CONTRACT_DEFECT_RULES } from './contract-defect-rules';

const RULE_CODES = CONTRACT_DEFECT_RULES.map(
    r => `CASE WHEN ${r.predicate} THEN '${r.code}' END`,
).join(', ');

// One row per live contract that breaks a rule; `visibleSql` is the caller's visible counterparty ids as text.
export function contractDefectRowsSql(visibleSql: string): string {
    return `(SELECT * FROM (SELECT "k"."id" AS "contractId", "k"."uuid"::text AS "contractUuid", "k"."number" AS "number",
        "k"."counterpartyId" AS "counterpartyId", "c"."id" AS "counterpartyRowId",
        coalesce(nullif("c"."shortName", ''), "c"."legalName") AS "counterpartyName",
        "k"."organizationId" AS "organizationId",
        (SELECT "o"."legalName" FROM "organization_requisites" "o" WHERE "o"."erpId" = "k"."organizationId") AS "organizationName",
        "k"."validFrom"::text AS "validFrom", "k"."validTo"::text AS "validTo",
        "c"."assignedManagerId" AS "managerId",
        (SELECT btrim(concat("a"."firstName", ' ', "a"."lastName")) FROM "administrator" "a" WHERE "a"."id"::text = "c"."assignedManagerId") AS "managerName",
        (SELECT "p"."id" FROM "partner_counterparty" "l" JOIN "partner" "p" ON "p"."id" = "l"."partnerId"
            WHERE "l"."counterpartyId" = "c"."id" AND "l"."validTo" IS NULL ORDER BY "l"."id" LIMIT 1) AS "partnerId",
        (SELECT "p"."name" FROM "partner_counterparty" "l" JOIN "partner" "p" ON "p"."id" = "l"."partnerId"
            WHERE "l"."counterpartyId" = "c"."id" AND "l"."validTo" IS NULL ORDER BY "l"."id" LIMIT 1) AS "partnerName",
        array_remove(ARRAY[${RULE_CODES}]::text[], NULL) AS "ruleCodes"
        FROM "contract" "k" JOIN "counterparty" "c" ON "c"."id"::text = "k"."counterpartyId"
        WHERE "k"."isActive" AND "k"."finishedOn" IS NULL AND "k"."counterpartyId" IN (${visibleSql})) "x"
        WHERE cardinality("x"."ruleCodes") > 0)`;
}
