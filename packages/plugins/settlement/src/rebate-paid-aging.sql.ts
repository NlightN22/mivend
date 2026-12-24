import { AGING_AGED, AGING_BASE } from './settlement-shop.sql';

// The ageing for the rebate paid base: a payment that names its order (an order link on a payment entry) first pays the sales of that
// order, oldest first; what no link covers is aged as before, oldest debt first. A link carries the sign of its entry (negative on a
// payment); payment links are read by magnitude. A linked refund is taken out of the lots whole, so a part-linked refund is assumed not to occur.
export const PAID_AGING_CTE = `${AGING_BASE}
link_ent AS (
    SELECT l.id AS lid, l."entryId" AS eid, l."orderErpId" AS ord,
        CASE WHEN t.category = 'payment' THEN ABS(l."amountMinor") ELSE l."amountMinor" END AS lamt,
        ent.org, ent.ctr, ent.amt, ent.date, t.category
    FROM settlement_order_link l
    JOIN ent ON ent.id = l."entryId"
    JOIN settlement_document_entry e ON e.id = ent.id
    JOIN settlement_document d ON d.id = e."documentId"
    JOIN settlement_document_type t ON t."documentType" = d."documentType"
),
paid_link AS (
    SELECT ord, org, ctr,
        COALESCE(SUM(lamt) FILTER (WHERE amt < 0), 0) AS gross,
        COALESCE(SUM(lamt) FILTER (WHERE amt > 0), 0) AS refund,
        GREATEST(COALESCE(SUM(lamt) FILTER (WHERE amt < 0), 0) - COALESCE(SUM(lamt) FILTER (WHERE amt > 0), 0), 0) AS paid
    FROM link_ent WHERE category = 'payment' GROUP BY ord, org, ctr
),
sale_link AS (
    SELECT eid, ord, org, ctr, lamt AS amt,
        SUM(lamt) OVER (PARTITION BY org, ctr, ord ORDER BY date, eid, lid) AS cum
    FROM link_ent WHERE category = 'sale' AND amt > 0 AND lamt > 0
),
cover AS (
    SELECT s.eid, s.org, s.ctr, GREATEST(0, LEAST(s.amt, COALESCE(p.paid, 0) - (s.cum - s.amt))) AS covered
    FROM sale_link s LEFT JOIN paid_link p ON p.ord = s.ord AND p.org = s.org AND p.ctr = s.ctr
),
entry_cover AS (SELECT eid, SUM(covered) AS covered FROM cover GROUP BY eid),
order_sales AS (SELECT ord, org, ctr, SUM(amt) AS sales FROM sale_link GROUP BY ord, org, ctr),
consumed AS (
    SELECT p.org, p.ctr, SUM(LEAST(p.gross, COALESCE(os.sales, 0) + p.refund)) AS used
    FROM paid_link p LEFT JOIN order_sales os ON os.ord = p.ord AND os.org = p.org AND os.ctr = p.ctr
    GROUP BY p.org, p.ctr
),
credit AS (
    SELECT bal.org, bal.ctr,
        GREATEST(COALESCE(SUM(-ent.amt) FILTER (WHERE ent.amt < 0), 0) + GREATEST(-bal.ob, 0)
            - COALESCE(MAX(consumed.used), 0), 0) AS total
    FROM bal LEFT JOIN ent ON ent.org = bal.org AND ent.ctr = bal.ctr
    LEFT JOIN consumed ON consumed.org = bal.org AND consumed.ctr = bal.ctr
    GROUP BY bal.org, bal.ctr, bal.ob
),
lot AS (
    SELECT ent.id, ent.org, ent.ctr, ent.amt - COALESCE(ec.covered, 0) AS amt, ent.due, 1 AS ord, ent.date AS dt
    FROM ent LEFT JOIN entry_cover ec ON ec.eid = ent.id
    WHERE ent.amt - COALESCE(ec.covered, 0) > 0
        AND NOT EXISTS (
            SELECT 1 FROM link_ent le JOIN paid_link p ON p.ord = le.ord AND p.org = le.org AND p.ctr = le.ctr
            WHERE le.eid = ent.id AND le.category = 'payment' AND le.amt > 0 AND p.gross > 0)
    UNION ALL
    SELECT NULL::int, bal.org, bal.ctr, bal.ob, CASE WHEN bal.credit THEN to_timestamp(0) END, 0, COALESCE(bal.od, to_timestamp(0))
    FROM bal WHERE bal.ob > 0 AND bal.cust
),
${AGING_AGED}`;
