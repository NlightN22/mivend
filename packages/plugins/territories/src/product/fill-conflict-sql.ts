import { derivedMembershipSql } from '../partner-territory/derived-membership-sql';

// A fill candidate partner whose counterparties' products another product territory of the channel already holds, on
// the periods the slice refresh would store: this territory's member periods plus the new one from :fillDay, crossed with its range.
const OVERLAP_FROM = (partner: string): string => `
    (SELECT "counterpartyId" FROM "partner_counterparty" WHERE "partnerId" = ${partner} AND "validTo" IS NULL) fcl
    CROSS JOIN LATERAL
    (SELECT d."validFrom", d."validTo" FROM (${derivedMembershipSql()}) d
      WHERE d."territoryId" = :fillTerritory AND d."counterpartyId" = fcl."counterpartyId"
     UNION ALL SELECT CAST(:fillDay AS date), NULL) mp
    JOIN "territory_product_range" fr ON fr."territoryId" = :fillTerritory
     AND daterange(fr."validFrom", fr."validTo") && daterange(mp."validFrom", mp."validTo")
    JOIN "territory_counterparty_product" x ON x."counterpartyId" = fcl."counterpartyId"
     AND x."channelId" = :fillChannel AND x."productId" = fr."productId" AND x."territoryId" <> :fillTerritory
     AND daterange(x."validFrom", x."validTo")
      && (daterange(mp."validFrom", mp."validTo") * daterange(fr."validFrom", fr."validTo"))`;

export const productConflictSql = (partner: string): string =>
    `EXISTS (SELECT 1 FROM ${OVERLAP_FROM(partner)})`;

// Why one partner is skipped: a holding territory, how many others, and the overlapping products.
export const conflictReasonSql = (partner: string): Record<string, string> => ({
    otherTerritoryName: `(SELECT min(t."name") FROM ${OVERLAP_FROM(partner)}
        JOIN "territory" t ON t."id" = x."territoryId")`,
    otherTerritories: `(SELECT count(DISTINCT x."territoryId") FROM ${OVERLAP_FROM(partner)})`,
    products: `(SELECT count(DISTINCT x."productId") FROM ${OVERLAP_FROM(partner)})`,
});
