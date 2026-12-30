// Ids of the sites of the partner(s) the counterparty in `ownExpr` belongs to (open links only): sites of the partner's
// active counterparties and directly linked sites; mirrors the partners plugin's site list.
export const PARTNER_SITE_IDS_SQL = (ownExpr: string): string => `
    SELECT tp2.id FROM trading_point tp2
      JOIN partner_counterparty pc2 ON pc2."counterpartyId"::text = tp2."counterpartyId" AND pc2."validTo" IS NULL
      JOIN counterparty sib ON sib.id = pc2."counterpartyId" AND sib."isActive"
     WHERE pc2."partnerId" IN (SELECT pc1."partnerId" FROM partner_counterparty pc1
                                WHERE pc1."counterpartyId"::text = ${ownExpr} AND pc1."validTo" IS NULL)
    UNION
    SELECT ps."siteId" FROM partner_site ps
     WHERE ps."validTo" IS NULL
       AND ps."partnerId" IN (SELECT pc1."partnerId" FROM partner_counterparty pc1
                               WHERE pc1."counterpartyId"::text = ${ownExpr} AND pc1."validTo" IS NULL)`;
