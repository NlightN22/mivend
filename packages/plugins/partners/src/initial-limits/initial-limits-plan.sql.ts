import { limitContractSql } from '@mivend/plugin-counterparty';
import { groupSubtreeSql } from 'shared';

const LIMIT_NUMERIC = (a: string): string =>
    `CASE WHEN ${a}."creditLimit" ~ '^[0-9]+(\\.[0-9]+)?$' THEN ${a}."creditLimit"::numeric ELSE 0 END`;

// $1: ledger currency codes; $2: partner ids to look at (null = every partner); $3: root counterparty groups, their whole subtree counts (null = any group).
// A candidate counterparty has an open link to an active partner with no credit figure and no positive limit on any credit contract.
export const CANDIDATES_SQL = `
SELECT p.id AS "partnerId", p.number AS "partnerNumber", p.name AS "partnerName",
       c.id AS "counterpartyId", c."erpId" AS "counterpartyErpId", c."shortName" AS "counterpartyName",
       k.id AS "contractId", k."erpId" AS "contractErpId", k."creditLimit" AS "currentLimit", k."debtDaysLimit" AS "currentDebtDays",
       COALESCE(t."turnover", 0)::text AS "turnover6mMinor", COALESCE(t."documents", 0) AS "saleDocuments6m"
FROM partner p
JOIN partner_counterparty pc ON pc."partnerId" = p.id AND pc."validTo" IS NULL
JOIN counterparty c ON c.id = pc."counterpartyId"
LEFT JOIN LATERAL (
    SELECT k.* FROM contract k
    WHERE k."counterpartyId" = c.id::text AND k."isActive" AND ${limitContractSql('k')}
    ORDER BY (k."erpId" IS NOT NULL AND k."erpId" = c."mainContractId") DESC, k.id ASC LIMIT 1
) k ON TRUE
LEFT JOIN LATERAL (
    SELECT SUM(r."turnoverMinor") AS turnover, SUM(r."saleDocuments") AS documents
    FROM settlement_turnover_daily r
    WHERE r."counterpartyErpId" = c."erpId" AND r."day" > CURRENT_DATE - INTERVAL '6 months'
      AND r."currency" = ANY($1::text[])
) t ON TRUE
WHERE p.status = 'active' AND COALESCE(p."creditLimitAmount", 0) = 0
  AND ($3::text[] IS NULL OR c."erpGroupLabel" IN ${groupSubtreeSql('$3::text[]')})
  AND ($2::int[] IS NULL OR p.id = ANY($2::int[]))
  AND NOT EXISTS (
      SELECT 1 FROM partner_counterparty o
      JOIN contract x ON x."counterpartyId" = o."counterpartyId"::text
      WHERE o."partnerId" = p.id AND o."validTo" IS NULL AND x."isActive" AND ${limitContractSql('x')}
        AND ${LIMIT_NUMERIC('x')} > 0)
ORDER BY p.id, c.id`;
