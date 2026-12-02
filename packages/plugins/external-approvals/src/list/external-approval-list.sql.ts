import { orderCounterpartyJoinSql } from '@mivend/plugin-erp-order';

const STATE_SQL = `CASE q."status"
    WHEN 'completed' THEN COALESCE(q."outcome", 'completed')
    WHEN 'accepted' THEN 'waiting'
    WHEN 'failed' THEN 'failed'
    WHEN 'not-required' THEN 'not-required'
    ELSE 'queued' END`;

// One row per request of either kind; the scope and the client filter narrow this derived table.
export const APPROVAL_UNION_SQL = `(
    SELECT 'order' AS "type", q."uuid"::text AS "uuid", o."id"::text AS "documentId",
        o."code" AS "documentNumber", counterparty."shortName" AS "subject",
        q."number" AS "requestNumber", q."createdAt" AS "createdAt", ${STATE_SQL} AS "state",
        q."approvalId" AS "approvalId", q."httpStatus" AS "httpStatus", NULL::int AS "anchorLineId",
        q."requestBody" -> 'credit' -> 'triggers' AS "creditTriggers"
    FROM "external_approval_request" q
    JOIN "order" o ON o."id" = q."orderId"
    LEFT JOIN "customer" customer ON customer."id" = o."customerId"
    LEFT JOIN "counterparty" counterparty ON ${orderCounterpartyJoinSql('o')}
    UNION ALL
    SELECT 'plan', q."uuid"::text, pl."id"::text, pt."number", d."name",
        NULL, q."createdAt", ${STATE_SQL}, q."approvalId", q."httpStatus", pt."anchorLineId", NULL::jsonb
    FROM "external_plan_approval_request" q
    LEFT JOIN "sales_plan_part" pt ON pt."id" = q."partId"
    LEFT JOIN "sales_plan" pl ON pl."id" = pt."planId"
    LEFT JOIN "department" d ON d."erpId" = pl."departmentErpId"
)`;
