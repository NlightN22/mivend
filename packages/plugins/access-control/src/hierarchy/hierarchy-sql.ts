// The rules of the reporting hierarchy as SQL, in one place (docs/access-control.md, "One hierarchy core").

// True when the person is a switched-off link: walks pass through it, it is nobody's head or member.
export const inactiveSql = (erpId: string): string =>
    `EXISTS (SELECT 1 FROM "employee_manager" x WHERE x."erpId" = ${erpId}
        AND (x."isActive" = false OR x."isDeleted" = true))`;

const accountSql = (erpId: string): string =>
    `EXISTS (SELECT 1 FROM "administrator" a WHERE a."customFieldsErpid" = ${erpId} AND a."deletedAt" IS NULL)`;

// $1 = the head's administrator id.
export const TEAM_SQL = `WITH RECURSIVE team("erpId", "own") AS (
        SELECT a."customFieldsErpid"::text, true FROM "administrator" a
        WHERE a."id"::text = $1 AND a."deletedAt" IS NULL AND a."customFieldsErpid" IS NOT NULL
        UNION
        SELECT em."erpId"::text, false FROM team t
        JOIN "employee_manager" em ON t."erpId" = ANY(em."managerErpIds"))
    SELECT DISTINCT t."erpId" AS "erpId", a."id"::text AS "administratorId" FROM team t
    LEFT JOIN "administrator" a ON a."customFieldsErpid" = t."erpId" AND a."deletedAt" IS NULL
    WHERE t."own" OR NOT ${inactiveSql('t."erpId"')}`;

// $1 = the person's ERP id. Climbs past inactive links and heads without an account.
export const ACCOUNT_HEADS_SQL = `WITH RECURSIVE up("erpId") AS (
        SELECT unnest(em."managerErpIds")::text FROM "employee_manager" em WHERE em."erpId" = $1
        UNION
        SELECT unnest(em."managerErpIds")::text FROM up u
        JOIN "employee_manager" em ON em."erpId" = u."erpId"
        WHERE ${inactiveSql('u."erpId"')} OR NOT ${accountSql('u."erpId"')})
    SELECT a."id"::text AS "administratorId" FROM up u
    JOIN "administrator" a ON a."customFieldsErpid" = u."erpId" AND a."deletedAt" IS NULL
    WHERE u."erpId" <> $1 AND NOT ${inactiveSql('u."erpId"')} ORDER BY a."id"`;

// Scalar subquery for joins: the nearest active head (ERP id), with or without an account; first in ERP order.
export const nearestHeadSql = (
    erpId: string,
): string => `(WITH RECURSIVE up("erpId", "rank", "seen") AS (
        SELECT h."id", ARRAY[h."n"], ARRAY[h."id"] FROM "employee_manager" em,
            unnest(em."managerErpIds"::text[]) WITH ORDINALITY h("id", "n") WHERE em."erpId" = ${erpId}
        UNION ALL
        SELECT h."id", u."rank" || h."n", u."seen" || h."id" FROM up u
        JOIN "employee_manager" em ON em."erpId" = u."erpId",
            unnest(em."managerErpIds"::text[]) WITH ORDINALITY h("id", "n")
        WHERE ${inactiveSql('u."erpId"')} AND NOT h."id" = ANY(u."seen"))
    SELECT u."erpId" FROM up u WHERE u."erpId" <> ${erpId} AND NOT ${inactiveSql('u."erpId"')}
    ORDER BY cardinality(u."rank"), u."rank" LIMIT 1)`;

// The one active root row (the general director); nothing when there is no single top.
export const TOP_ERP_ID_SQL = `(SELECT MIN(em."erpId") FROM "employee_manager" em
    WHERE em."absenceReason" = 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW' AND em."isActive" = true AND em."isDeleted" = false
    HAVING COUNT(*) = 1)`;
