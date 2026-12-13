import { partnerOwnerSql } from 'shared';

// SQL twins of partner-defect-rules.ts; the integration tests keep them in step.
export const PARTNER_WITHOUT_MANAGER_SQL = `"p"."retiredIntoPartnerId" IS NULL AND "p"."status" = 'active'
    AND btrim(coalesce(${partnerOwnerSql('"p"."id"')}, '')) = ''`;

export const COUNTERPARTY_WITHOUT_PARTNER_SQL = `NOT EXISTS (SELECT 1 FROM "partner_counterparty" "pc"
    JOIN "partner" "cp" ON "cp"."id" = "pc"."partnerId"
    WHERE "pc"."counterpartyId" = "c"."id" AND "pc"."validTo" IS NULL AND "cp"."retiredIntoPartnerId" IS NULL)`;

// The counterparty's current (direct) ERP group name; the stored code when the group mirror has no such group, empty without a group.
export const COUNTERPARTY_GROUP_NAME_SQL = `COALESCE((SELECT NULLIF(g."name", '') FROM counterparty_group_erp g
    WHERE g."erpId" = "c"."erpGroupLabel" LIMIT 1), "c"."erpGroupLabel", '')`;
