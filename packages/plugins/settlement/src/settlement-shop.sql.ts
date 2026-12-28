import { creditContractSql } from '@mivend/plugin-counterparty';

// Totals include all counterparty balances, known contract or not; only customer ones are aged.
// Positive opening balance = oldest debt, already overdue. Missing term = no due date, not zero;
// a non-credit contract takes no counterparty term and its opening debt has no due date.
export const AGING_BASE = `
bal AS (
    SELECT b."organizationErpId" AS org, b."contractId" AS ctr, b."openingDate" AS od,
        b."openingBalance" AS ob, b."closingBalance" AS cb, b.currency,
        CASE WHEN NOT (${creditContractSql('c')}) THEN NULL
            WHEN c."controlledIndividually" IS TRUE AND c."debtDaysLimit" > 0
            THEN c."debtDaysLimit" ELSE NULLIF(cp."paymentDelayDays", 0) END AS delay,
        (c."controlledIndividually" IS TRUE AND c."debtDaysLimit" > 0) AS indiv,
        (${creditContractSql('c')}) AS credit,
        c.name AS cname, (c."isCustomerContract" IS TRUE) AS cust
    FROM settlement_balance b
    LEFT JOIN contract c ON c.id::text = b."contractId"
    LEFT JOIN counterparty cp ON cp.id::text = b."counterpartyId"
    WHERE b."counterpartyId" = $1 AND NOT b."isDeleted"
),
ent AS (
    SELECT e.id, bal.org, bal.ctr, d.date, e."amountMinor" AS amt,
        COALESCE(e."dueDate", d.date + bal.delay * interval '1 day') AS due
    FROM settlement_document_entry e
    JOIN settlement_document d ON d.id = e."documentId" AND NOT d."isDeleted"
    JOIN bal ON bal.org = e."organizationErpId" AND bal.ctr = e."contractId"
    WHERE e."counterpartyId" = $1 AND bal.cust AND (bal.od IS NULL OR d.date >= bal.od)
),
`;

const AGING_CREDIT = `credit AS (
    SELECT bal.org, bal.ctr,
        COALESCE(SUM(-ent.amt) FILTER (WHERE ent.amt < 0), 0) + GREATEST(-bal.ob, 0) AS total
    FROM bal LEFT JOIN ent ON ent.org = bal.org AND ent.ctr = bal.ctr
    GROUP BY bal.org, bal.ctr, bal.ob
),
`;

const AGING_LOT = `lot AS (
    SELECT ent.id, ent.org, ent.ctr, ent.amt, ent.due, 1 AS ord, ent.date AS dt
    FROM ent WHERE ent.amt > 0
    UNION ALL
    SELECT NULL::int, bal.org, bal.ctr, bal.ob, CASE WHEN bal.credit THEN to_timestamp(0) END, 0, COALESCE(bal.od, to_timestamp(0))
    FROM bal WHERE bal.ob > 0 AND bal.cust
),
`;

export const AGING_AGED = `aged AS (
    SELECT lot.id, lot.org, lot.ctr, lot.due,
        GREATEST(0, LEAST(lot.amt, SUM(lot.amt) OVER (
            PARTITION BY lot.org, lot.ctr ORDER BY lot.ord, lot.dt, lot.id) - credit.total)) AS open
    FROM lot JOIN credit ON credit.org = lot.org AND credit.ctr = lot.ctr
)`;

export const AGING_CTE = `${AGING_BASE}${AGING_CREDIT}${AGING_LOT}${AGING_AGED}`;

export const ORDER_REFS_SQL = `COALESCE((
    SELECT json_agg(json_build_object(
        'orderId', CASE WHEN o."customFieldsCounterpartyid" = e."counterpartyId" THEN l."orderId" END,
        'orderErpId', l."orderErpId", 'amount', l."amountMinor",
        'orderCode', CASE WHEN o."customFieldsCounterpartyid" = e."counterpartyId" THEN o.code END
    ) ORDER BY l.id)
    FROM settlement_order_link l LEFT JOIN "order" o ON o.id = l."orderId"
    WHERE l."entryId" = e.id), '[]'::json)`;

export const escapeLike = (term: string): string => term.replace(/[\\%_]/g, '\\$&');
