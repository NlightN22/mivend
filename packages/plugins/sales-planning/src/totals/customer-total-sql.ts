// Named parameters of every query built here; visibility parameters come from visibilityClause.
// A plan is counted when its approved version has the same basis and KPI definition and lies inside the period.
const PLANS = `
    pl AS (SELECT p."id" AS "planId", p."number", p."territoryId", p."periodStart" AS "s", p."periodEnd" AS "e",
            v."id" AS "versionId", v."basis", v."snapshot" -> 'kpis' -> :ctMetric AS "kpi",
            (p."effectiveVersionId" IS NOT NULL) AS "approved"
        FROM "sales_plan" p
        JOIN "sales_plan_version" v ON v."id" = COALESCE(p."effectiveVersionId",
            (SELECT lv."id" FROM "sales_plan_version" lv WHERE lv."planId" = p."id" ORDER BY lv."versionNumber" DESC LIMIT 1))
        WHERE p."territoryId" IS NOT NULL AND p."periodStart" <= :ctTo::date AND p."periodEnd" >= :ctFrom::date
          AND (p."effectiveVersionId" IS NOT NULL OR v."status" IN ('draft', 'submitted', 'returned')))`;

const STATE = `CASE
    WHEN NOT pl."approved" THEN 'draft'
    WHEN pl."basis" <> :ctBasis THEN 'otherBasis'
    WHEN pl."kpi" ->> 'unit' IS DISTINCT FROM :ctUnit OR pl."kpi" ->> 'factSource' IS DISTINCT FROM :ctSource
      OR NOT (pl."kpi" -> 'filters' @> :ctFilters::jsonb AND pl."kpi" -> 'filters' <@ :ctFilters::jsonb) THEN 'otherDefinition'
    WHEN pl."s" >= :ctFrom::date AND pl."e" <= :ctTo::date THEN 'inside'
    WHEN pl."s" <= :ctFrom::date AND pl."e" >= :ctTo::date THEN 'longer'
    ELSE 'partial' END`;

// Overlapping inside plans of one slot (primary: the channel; product: the territory) count once: walked from the
// longest down, a plan is left out only when it overlaps one already counted. Needs WITH RECURSIVE.
const parts = (visible: string): string => `
    raw AS (SELECT p."id" AS "partnerId", t."id" AS "territoryId", pl."planId", pl."number", pl."s", pl."e",
            CASE WHEN t."type" = 'primary' THEN 'c' || t."channelId" ELSE 't' || t."id" END AS "slot",
            (t."id" IN (SELECT "id" FROM vis)) AS "visible", ${STATE} AS "base",
            sum(l."amount")::float8 AS "amount", max(mg."subjectId") AS "managerErpId"
        FROM pl
        JOIN "territory" t ON t."id" = pl."territoryId"
        JOIN "sales_plan_line" l ON l."versionId" = pl."versionId" AND l."kind" = 'partner' AND l."metric" = :ctMetric
        LEFT JOIN "sales_plan_line" mg ON mg."id" = l."parentLineId" AND mg."kind" = 'manager'
        JOIN "partner" p ON p."uuid"::text = l."subjectId"
        ${visible}
        GROUP BY p."id", t."id", pl."planId", pl."number", pl."s", pl."e", pl."approved", pl."basis", pl."kpi"),
    cand AS (SELECT raw."partnerId", raw."slot", raw."planId", daterange(raw."s", raw."e", '[]') AS "days",
            row_number() OVER (PARTITION BY raw."partnerId", raw."slot"
                ORDER BY raw."e" - raw."s" DESC, raw."s", raw."planId") AS "rank"
        FROM raw WHERE raw."base" = 'inside' AND raw."visible"),
    walk AS (SELECT cand."partnerId", cand."slot", cand."planId", cand."rank", true AS "kept",
            datemultirange(cand."days") AS "taken"
        FROM cand WHERE cand."rank" = 1
        UNION ALL SELECT n."partnerId", n."slot", n."planId", n."rank", NOT (w."taken" && datemultirange(n."days")),
            CASE WHEN w."taken" && datemultirange(n."days") THEN w."taken" ELSE w."taken" + datemultirange(n."days") END
        FROM walk w JOIN cand n ON n."partnerId" = w."partnerId" AND n."slot" = w."slot"
            AND n."rank" = w."rank" + 1),
    part AS (SELECT raw.*, CASE WHEN raw."base" <> 'inside' THEN raw."base"
            WHEN walk."kept" IS FALSE THEN 'overlap' ELSE 'counted' END AS "state"
        FROM raw LEFT JOIN walk ON walk."partnerId" = raw."partnerId" AND walk."planId" = raw."planId")`;

const MEMBERSHIP_IN_PERIOD = `m."validFrom" <= :ctTo::date AND (m."validTo" IS NULL OR m."validTo" > :ctFrom::date)`;

const visibleTerritories = (visibility: string | null): string =>
    `vis AS (SELECT t."id" FROM "territory" t ${visibility ? `WHERE ${visibility}` : ''})`;

// The ERP id of the administrator a column points at.
const erpOf = (idSql: string): string =>
    `(SELECT ad."customFieldsErpid" FROM "administrator" ad WHERE ad."id"::text = ${idSql} AND ad."deletedAt" IS NULL)`;

const ASSIGNEE = `(SELECT a."administratorId" FROM "territory_assignee" a WHERE a."territoryId" = pr."territoryId"
    AND a."validFrom" <= :ctToday::date AND (a."validTo" IS NULL OR a."validTo" > :ctToday::date) LIMIT 1)`;

// One row per partner with a part the caller sees; team = false places everybody (the whole company).
export function customerTotalCtes(visibility: string | null, team: boolean): string {
    const inTeam = (sql: string): string =>
        team ? `CASE WHEN ${sql} IN (:...ctTeam) THEN ${sql} END` : sql;
    return `${visibleTerritories(visibility)}, ${PLANS}, ${parts('')},
    seen AS (SELECT "partnerId" FROM part WHERE "visible"
        UNION SELECT m."partnerId" FROM "partner_territory_member" m JOIN vis ON vis."id" = m."territoryId"
            WHERE ${MEMBERSHIP_IN_PERIOD}),
    pr AS (SELECT u."partnerId", u."territoryId", bool_or(u."state" = 'counted') AS "counted",
            sum(u."amount") FILTER (WHERE u."state" = 'counted') AS "amount",
            bool_or(u."state" = 'draft') AS "draft",
            bool_or(u."state" IN ('longer', 'partial', 'overlap', 'otherBasis', 'otherDefinition')) AS "notAdded",
            COALESCE(max(u."managerErpId") FILTER (WHERE u."state" = 'counted'), max(u."managerErpId")) AS "managerErpId"
        FROM (SELECT "partnerId", "territoryId", "state", "amount", "managerErpId" FROM part
            UNION ALL SELECT m."partnerId", m."territoryId", NULL, NULL, NULL FROM "partner_territory_member" m
                WHERE ${MEMBERSHIP_IN_PERIOD}) u
        WHERE u."partnerId" IN (SELECT "partnerId" FROM seen)
        GROUP BY u."partnerId", u."territoryId"),
    pp AS (SELECT pr.*, t."type", (pr."territoryId" IN (SELECT "id" FROM vis)) AS "visible",
            COALESCE(${inTeam('pr."managerErpId"')}, ${inTeam(erpOf(ASSIGNEE))},
                ${inTeam(erpOf('t."headAdministratorId"'))}) AS "person"
        FROM pr JOIN "territory" t ON t."id" = pr."territoryId"),
    cust AS (SELECT pp."partnerId",
            (array_agg(pp."person" ORDER BY (pp."type" = 'primary') DESC, pp."counted" IS TRUE DESC, pp."territoryId")
                FILTER (WHERE pp."visible"))[1] AS "person",
            sum(pp."amount") FILTER (WHERE pp."visible") AS "total",
            sum(pp."amount") FILTER (WHERE pp."visible" AND pp."type" = 'primary') AS "primaryAmount",
            sum(pp."amount") FILTER (WHERE pp."visible" AND pp."type" = 'product') AS "productAmount",
            COALESCE(bool_or(pp."visible" AND pp."type" = 'primary'), false)
                AND NOT COALESCE(bool_or(pp."visible" AND pp."type" = 'primary' AND pp."counted"), false) AS "missingPrimary",
            COALESCE(bool_or(pp."visible" AND pp."type" = 'product' AND pp."counted" IS NOT TRUE), false) AS "missingProduct",
            COALESCE(bool_or(pp."visible" AND pp."draft"), false) AS "draftOnly",
            COALESCE(bool_or(pp."visible" AND pp."notAdded"), false) AS "notAdded",
            bool_or(NOT pp."visible") AS "otherTerritory"
        FROM pp GROUP BY pp."partnerId")`;
}

// A partner is named only inside the caller's partner scope; outside it the row stays, unnamed.
export const customerRows = (visible: string | null): string => {
    const gate = (column: string): string =>
        visible ? `CASE WHEN ${visible} THEN ${column} END` : column;
    return `
    SELECT cust.*, ${gate('p."name"')} AS "partnerName", ${gate('p."number"')} AS "partnerNumber"
    FROM cust JOIN "partner" p ON p."id" = cust."partnerId"`;
};

export const personRows = (): string => `
    SELECT cust."person", count(*)::int AS "customers", sum(cust."total") AS "total",
        sum(cust."primaryAmount") AS "primaryAmount", sum(cust."productAmount") AS "productAmount",
        count(*) FILTER (WHERE cust."missingPrimary")::int AS "missingPrimary",
        count(*) FILTER (WHERE cust."missingProduct")::int AS "missingProduct",
        count(*) FILTER (WHERE cust."draftOnly")::int AS "draftOnly",
        count(*) FILTER (WHERE cust."notAdded")::int AS "notAdded",
        count(*) FILTER (WHERE cust."otherTerritory")::int AS "otherTerritory"
    FROM cust GROUP BY cust."person"`;

// The plans of the visible parts of the page's partners, and their memberships in the same territories.
export function partDetailCtes(visibility: string | null): string {
    return `${visibleTerritories(visibility)}, ${PLANS},
    ${parts('WHERE p."id" IN (:...ctIds)')}`;
}

export const planDetailRows = (): string => `
    SELECT part."partnerId", part."territoryId", part."planId", part."number", part."s"::text AS "periodStart",
        part."e"::text AS "periodEnd", part."amount", part."state" FROM part WHERE part."visible"`;

export const membershipRows = (): string => `
    SELECT m."partnerId", m."territoryId", m."validFrom"::text AS "validFrom", m."validTo"::text AS "validTo"
    FROM "partner_territory_member" m JOIN vis ON vis."id" = m."territoryId"
    WHERE m."partnerId" IN (:...ctIds) AND ${MEMBERSHIP_IN_PERIOD}`;
