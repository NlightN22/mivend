// A fill candidate whose products another product territory of the channel already holds, on the periods the slice
// refresh would store: the member periods of this territory, the new one from :fillDay included, crossed with its range.
const OVERLAP_FROM = (counterparty: string): string => `
    (SELECT "validFrom", "validTo" FROM "territory_member"
      WHERE "territoryId" = :fillTerritory AND "counterpartyId" = ${counterparty}
     UNION ALL SELECT CAST(:fillDay AS date), NULL) mp
    JOIN "territory_product_range" fr ON fr."territoryId" = :fillTerritory
     AND daterange(fr."validFrom", fr."validTo") && daterange(mp."validFrom", mp."validTo")
    JOIN "territory_counterparty_product" x ON x."counterpartyId" = ${counterparty}
     AND x."channelId" = :fillChannel AND x."productId" = fr."productId" AND x."territoryId" <> :fillTerritory
     AND daterange(x."validFrom", x."validTo")
      && (daterange(mp."validFrom", mp."validTo") * daterange(fr."validFrom", fr."validTo"))`;

export const productConflictSql = (counterparty: string): string =>
    `EXISTS (SELECT 1 FROM ${OVERLAP_FROM(counterparty)})`;

// Why one counterparty is skipped: a holding territory, how many others, and the overlapping products.
export const conflictReasonSql = (counterparty: string): Record<string, string> => ({
    otherTerritoryName: `(SELECT min(t."name") FROM ${OVERLAP_FROM(counterparty)}
        JOIN "territory" t ON t."id" = x."territoryId")`,
    otherTerritories: `(SELECT count(DISTINCT x."territoryId") FROM ${OVERLAP_FROM(counterparty)})`,
    products: `(SELECT count(DISTINCT x."productId") FROM ${OVERLAP_FROM(counterparty)})`,
});
