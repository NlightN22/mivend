// SQL twins of partner-defect-rules.ts; the integration tests keep them in step.
export const PARTNER_WITHOUT_MANAGER_SQL = `"p"."retiredIntoPartnerId" IS NULL AND "p"."status" = 'active'
    AND btrim(coalesce("p"."responsibleAdministratorId", '')) = ''`;

export const COUNTERPARTY_WITHOUT_PARTNER_SQL = `NOT EXISTS (SELECT 1 FROM "partner_counterparty" "pc"
    JOIN "partner" "cp" ON "cp"."id" = "pc"."partnerId"
    WHERE "pc"."counterpartyId" = "c"."id" AND "pc"."validTo" IS NULL AND "cp"."retiredIntoPartnerId" IS NULL)`;
