import { limitContractSql } from '@mivend/plugin-counterparty';

const NUM = (column: string): string =>
    `CASE WHEN ${column} ~ '^[0-9]+(\\.[0-9]+)?$' THEN ${column}::numeric END`;

// An echoed pair that differs from the intended one; a null intended side is no intent. $1: how many rows at most.
// Not while an own send waits for its echo (creditChangeVersion set), and not twice for the same observed values within 10 minutes.
export const DIVERGED_CONTRACTS_SQL = `
SELECT k.id, k.uuid, k."intendedVersion", k."creditLimit", k."debtDaysLimit", k."intendedCreditLimit", k."intendedDebtDaysLimit"
FROM contract k
WHERE k."isActive" AND k."intendedVersion" IS NOT NULL AND k."creditChangeVersion" IS NULL
  AND ((k."intendedCreditLimit" IS NOT NULL AND ${NUM('k."creditLimit"')} IS DISTINCT FROM ${NUM('k."intendedCreditLimit"')})
    OR (k."intendedDebtDaysLimit" IS NOT NULL AND k."debtDaysLimit" IS DISTINCT FROM k."intendedDebtDaysLimit"))
  AND NOT EXISTS (SELECT 1 FROM contract_limit_reconcile_log l
      WHERE l."contractId" = k.id AND l."intendedVersion" = k."intendedVersion"
        AND l."observedLimit" IS NOT DISTINCT FROM k."creditLimit" AND l."observedDebtDays" IS NOT DISTINCT FROM k."debtDaysLimit"
        AND l."createdAt" > now() - interval '10 minutes')
ORDER BY k.id
LIMIT $1`;

// A partner whose figure is below what its open counterparties' credit contracts add up to (amount) or below their longest term.
export const BROKEN_CHAIN_SQL = `
SELECT p.id AS "partnerId", p."creditLimitAmount", p."creditTermDays", round(s."limitSum", 2)::text AS "limitSum", s."maxDays"
FROM partner p
JOIN LATERAL (
    SELECT COALESCE(SUM(CASE WHEN k."controlledIndividually" IS NOT TRUE THEN ${NUM('k."creditLimit"')} END), 0) AS "limitSum",
           MAX(k."debtDaysLimit") AS "maxDays"
    FROM partner_counterparty o
    JOIN contract k ON k."counterpartyId" = o."counterpartyId"::text
    WHERE o."partnerId" = p.id AND o."validTo" IS NULL AND k."isActive" AND ${limitContractSql('k')}
) s ON TRUE
WHERE p.status = 'active' AND (p."creditLimitAmount" IS NOT NULL OR p."creditTermDays" IS NOT NULL)
  AND ((p."creditLimitAmount" IS NOT NULL AND p."creditLimitAmount" < s."limitSum")
    OR (p."creditTermDays" IS NOT NULL AND s."maxDays" IS NOT NULL AND p."creditTermDays" < s."maxDays"))
ORDER BY p.id
LIMIT $1`;
