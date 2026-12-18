import { orderCounterpartyJoinSql } from '@mivend/plugin-erp-order';

const STATE_SQL = `CASE q."status"
    WHEN 'completed' THEN COALESCE(q."outcome", 'completed')
    WHEN 'accepted' THEN 'waiting'
    WHEN 'failed' THEN 'failed'
    WHEN 'not-required' THEN 'not-required'
    ELSE 'queued' END`;

// One row per request of the listed kinds; the scope and the client filter narrow this derived table.
export const APPROVAL_UNION_SQL = `(
    SELECT 'order' AS "type", q."uuid"::text AS "uuid", o."id"::text AS "documentId",
        o."code" AS "documentNumber", counterparty."shortName" AS "subject",
        q."number" AS "requestNumber", q."createdAt" AS "createdAt", ${STATE_SQL} AS "state",
        q."approvalId" AS "approvalId", q."httpStatus" AS "httpStatus", NULL::int AS "anchorLineId",
        q."requestBody" -> 'credit' -> 'triggers' AS "creditTriggers",
        q."approvalType"::text AS "approvalType"
    FROM "external_approval_request" q
    JOIN "order" o ON o."id" = q."orderId"
    LEFT JOIN "customer" customer ON customer."id" = o."customerId"
    LEFT JOIN "counterparty" counterparty ON ${orderCounterpartyJoinSql('o')}
    UNION ALL
    SELECT 'plan', q."uuid"::text, pl."id"::text, pt."number", d."name",
        NULL, q."createdAt", ${STATE_SQL}, q."approvalId", q."httpStatus", pt."anchorLineId", NULL::jsonb, NULL::text
    FROM "external_plan_approval_request" q
    LEFT JOIN "sales_plan_part" pt ON pt."id" = q."partId"
    LEFT JOIN "sales_plan" pl ON pl."id" = pt."planId"
    LEFT JOIN "department" d ON d."erpId" = pl."departmentErpId"
    UNION ALL
    SELECT 'plan-cancel', q."uuid"::text, pl."id"::text, c."number", d."name",
        NULL, q."createdAt", ${STATE_SQL}, q."approvalId", q."httpStatus",
        (SELECT l."id" FROM "sales_plan_line" l WHERE l."versionId" = c."versionId"
            AND l."parentLineId" IS NULL ORDER BY l."id" LIMIT 1), NULL::jsonb, NULL::text
    FROM "external_plan_cancel_request" q
    JOIN "sales_plan_cancellation" c ON c."id" = q."cancellationId"
    JOIN "sales_plan" pl ON pl."id" = c."planId"
    LEFT JOIN "department" d ON d."erpId" = pl."departmentErpId"
    UNION ALL
    SELECT 'slice-set', q."uuid"::text, s."code", a."number", s."name",
        NULL, q."createdAt", ${STATE_SQL}, q."approvalId", q."httpStatus", NULL::int, NULL::jsonb, NULL::text
    FROM "external_slice_set_request" q
    JOIN "sales_slice_set_approval" a ON a."id" = q."approvalRequestId"
    JOIN "sales_slice_set" s ON s."id" = a."setId"
    UNION ALL
    SELECT 'reservation', q."uuid"::text, o."id"::text, o."code", counterparty."shortName",
        t."number", q."createdAt", ${STATE_SQL}, q."approvalId", q."httpStatus", NULL::int, NULL::jsonb, NULL::text
    FROM "external_reservation_approval_request" q
    JOIN "reservation_term_request" t ON t."id" = q."termRequestId"
    JOIN "order" o ON o."id" = CASE WHEN t."orderId" ~ '^[1-9][0-9]{0,8}$' THEN t."orderId"::int END
    LEFT JOIN "customer" customer ON customer."id" = o."customerId"
    LEFT JOIN "counterparty" counterparty ON ${orderCounterpartyJoinSql('o')}
)`;
