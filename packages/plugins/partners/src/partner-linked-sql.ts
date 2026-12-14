import type { VisibleCounterparties } from './partner-list-query';

// An open link to a counterparty the caller sees; null = the caller sees every counterparty.
export function linkedPartnerSql(partnerId: string, visible: VisibleCounterparties | null): string {
    const seen = visible ? ` AND "vl"."counterpartyId"::text IN (${visible.sql})` : '';
    return `EXISTS (SELECT 1 FROM "partner_counterparty" "vl" WHERE "vl"."partnerId" = ${partnerId}
        AND "vl"."validTo" IS NULL${seen})`;
}
