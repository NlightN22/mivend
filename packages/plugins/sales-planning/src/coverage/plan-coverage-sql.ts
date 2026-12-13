import type { TerritoryType } from '@mivend/plugin-territories';

// Named parameters of every query built here; the visibility parameters come from visibilityClause.
export const TODAY = 'pcToday';
export const TYPE = 'pcType';

export interface CoverageSql {
    // CTE list without WITH: vt, cur, st (plan state per visible territory), mem, and the outside sets.
    ctes: string;
}

const covers = (alias: string): string =>
    `${alias}."periodStart" <= :${TODAY}::date AND ${alias}."periodEnd" >= :${TODAY}::date`;

const running = (alias: string): string =>
    `${alias}."validFrom" <= :${TODAY}::date AND (${alias}."validTo" IS NULL OR ${alias}."validTo" > :${TODAY}::date)`;

// Visible active territories of the type, with the plans of today and their state: planned, cancelled or noPlan.
const stateCtes = (visibility: string | null): string => `
    vt AS (SELECT t."id", t."name", t."channelId" FROM "territory" t
        WHERE t."status" = 'active' AND t."type" = :${TYPE} ${visibility ? `AND ${visibility}` : ''}),
    cur AS (SELECT p."id", p."territoryId", p."effectiveVersionId" FROM "sales_plan" p
        JOIN vt ON vt."id" = p."territoryId" WHERE ${covers('p')}),
    st AS (SELECT vt."id", vt."name", vt."channelId", CASE
            WHEN EXISTS (SELECT 1 FROM cur WHERE cur."territoryId" = vt."id" AND cur."effectiveVersionId" IS NOT NULL) THEN 'planned'
            WHEN EXISTS (SELECT 1 FROM cur JOIN "sales_plan_cancellation" x ON x."planId" = cur."id" AND x."status" = 'approved'
                WHERE cur."territoryId" = vt."id") THEN 'cancelled'
            ELSE 'noPlan' END AS "state"
        FROM vt),
    mem AS (SELECT m."territoryId", m."partnerId", min(m."validFrom") AS "since" FROM "partner_territory_member" m
        JOIN vt ON vt."id" = m."territoryId" WHERE ${running('m')}
        GROUP BY m."territoryId", m."partnerId")`;

// A partner is in the plan when any effective version of today holds it as a member or as a partner line.
const OUTSIDE_PARTNERS = `
    planned AS (
        SELECT cur."territoryId", j."uuid" FROM cur
            JOIN "sales_plan_version" v ON v."id" = cur."effectiveVersionId"
            CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(v."snapshot" -> 'members', '[]'::jsonb)) j("uuid")
        UNION
        SELECT cur."territoryId", l."subjectId" FROM cur
            JOIN "sales_plan_line" l ON l."versionId" = cur."effectiveVersionId" AND l."kind" = 'partner'),
    outc AS (SELECT mem."territoryId", mem."partnerId", mem."since", NULL::int AS "pairs" FROM mem
        JOIN st ON st."id" = mem."territoryId" AND st."state" = 'planned'
        JOIN "partner" p ON p."id" = mem."partnerId"
        WHERE NOT EXISTS (SELECT 1 FROM planned WHERE planned."territoryId" = mem."territoryId" AND planned."uuid" = p."uuid"::text))`;

// Pairs of today (a partner by the link of today) missing from the frozen rows of today; a product without an ERP id can never be frozen, so it is left out.
const OUTSIDE_PAIRS = `
    frz AS (SELECT cur."territoryId", r."partnerUuid"::text AS "uuid", r."productErpId" FROM cur
        JOIN "sales_plan_version_range" r ON r."versionId" = cur."effectiveVersionId"
         AND r."productTerritoryId" = cur."territoryId" AND ${running('r')}),
    outp AS (SELECT DISTINCT s."territoryId", p."id" AS "partnerId", s."productId" FROM "territory_counterparty_product" s
        JOIN st ON st."id" = s."territoryId" AND st."state" = 'planned'
        JOIN "partner_counterparty" pc ON pc."counterpartyId" = s."counterpartyId" AND ${running('pc')}
        JOIN "partner" p ON p."id" = pc."partnerId"
        JOIN "product" pr ON pr."id" = s."productId" AND pr."deletedAt" IS NULL AND pr."customFieldsExternalid" <> ''
        WHERE ${running('s')} AND NOT EXISTS (SELECT 1 FROM frz WHERE frz."territoryId" = s."territoryId"
            AND frz."uuid" = p."uuid"::text AND frz."productErpId" = pr."customFieldsExternalid")),
    outc AS (SELECT outp."territoryId", outp."partnerId", mem."since", count(*)::int AS "pairs" FROM outp
        LEFT JOIN mem ON mem."territoryId" = outp."territoryId" AND mem."partnerId" = outp."partnerId"
        GROUP BY outp."territoryId", outp."partnerId", mem."since")`;

export function coverageCtes(type: TerritoryType, visibility: string | null): string {
    return `${stateCtes(visibility)}, ${type === 'product' ? OUTSIDE_PAIRS : OUTSIDE_PARTNERS}`;
}

const HAS_ASSIGNEE = `EXISTS (SELECT 1 FROM "territory_assignee" a
    JOIN "administrator" ad ON ad."id"::text = a."administratorId" AND ad."deletedAt" IS NULL
    WHERE a."territoryId" = st."id" AND ${running('a')})`;

// One row per visible territory.
export const territoryRows = (): string => `
    SELECT st."id" AS "territoryId", st."name" AS "territoryName", st."channelId", ch."name" AS "channelName",
        st."state" AS "planState", COALESCE(mc."n", 0)::int AS "members",
        CASE WHEN ${HAS_ASSIGNEE} THEN 'assigned' ELSE 'none' END AS "assignee",
        CASE WHEN st."state" = 'planned' THEN COALESCE(oc."partners", 0)::int END AS "outsidePartners",
        CASE WHEN st."state" = 'planned' THEN oc."pairs"::int END AS "outsidePairs"
    FROM st JOIN "sales_channel" ch ON ch."id" = st."channelId"
    LEFT JOIN (SELECT "territoryId", count(*) AS "n" FROM mem GROUP BY "territoryId") mc ON mc."territoryId" = st."id"
    LEFT JOIN (SELECT "territoryId", count(*) AS "partners", sum("pairs") AS "pairs" FROM outc GROUP BY "territoryId") oc
        ON oc."territoryId" = st."id"`;

// One row per (territory, partner) outside the approved plan; the partner is named only inside the caller's partner scope.
export const partnerRows = (visible: string | null): string => {
    const gate = (column: string): string =>
        visible ? `CASE WHEN ${visible} THEN ${column} END` : column;
    return `
    SELECT st."id" AS "territoryId", st."name" AS "territoryName", st."channelId", ch."name" AS "channelName",
        ${gate('p."id"')} AS "partnerId", ${gate('p."name"')} AS "partnerName", ${gate('p."number"')} AS "partnerNumber",
        outc."since"::text AS "since", outc."pairs" AS "outsidePairs", outc."partnerId" AS "rowKey"
    FROM outc JOIN st ON st."id" = outc."territoryId"
    JOIN "sales_channel" ch ON ch."id" = st."channelId"
    JOIN "partner" p ON p."id" = outc."partnerId"`;
};

export const summaryRow = (): string => `
    SELECT count(*)::int AS "territories",
        count(*) FILTER (WHERE r."planState" = 'planned')::int AS "planned",
        count(*) FILTER (WHERE r."planState" = 'noPlan')::int AS "noPlan",
        count(*) FILTER (WHERE r."planState" = 'cancelled')::int AS "cancelled",
        count(*) FILTER (WHERE r."members" > 0 AND r."assignee" = 'none')::int AS "withoutAssignee",
        count(*) FILTER (WHERE r."outsidePartners" > 0)::int AS "territoriesOutside",
        (SELECT count(DISTINCT "partnerId") FROM outc)::int AS "outsidePartners",
        COALESCE(sum(r."outsidePairs"), 0)::float8 AS "outsidePairs"
    FROM (${territoryRows()}) r`;
