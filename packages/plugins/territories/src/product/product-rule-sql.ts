import { typedConditionsSql } from './product-typed-characteristics';
import type { ProductRuleFilter, ProductRuleRow } from './product-rule-types';

export const PRODUCT_MANUFACTURER_COLUMN = 'customFieldsManufacturerid';

export class SqlParams {
    readonly values: unknown[] = [];

    add(value: unknown): string {
        this.values.push(value);
        return `$${this.values.length}`;
    }
}

export const filterConditionSql = (filter: ProductRuleFilter, params: SqlParams): string => {
    const parts = ['p."deletedAt" IS NULL'];
    if (filter.collectionIds) {
        parts.push(`EXISTS (SELECT 1 FROM product_variant pv
            JOIN collection_product_variants_product_variant cpv ON cpv."productVariantId" = pv.id
            WHERE pv."productId" = p.id AND pv."deletedAt" IS NULL
              AND cpv."collectionId" = ANY(${params.add(filter.collectionIds)}::int[]))`);
    }
    if (filter.manufacturerIds) {
        parts.push(
            `p."${PRODUCT_MANUFACTURER_COLUMN}" = ANY(${params.add(filter.manufacturerIds)}::int[])`,
        );
    }
    for (const values of filter.properties ?? []) {
        const ref = params.add(values);
        parts.push(`(EXISTS (SELECT 1 FROM product_facet_values_facet_value pf
              WHERE pf."productId" = p.id AND pf."facetValueId" = ANY(${ref}::int[]))
            OR EXISTS (SELECT 1 FROM product_variant pv
              JOIN product_variant_facet_values_facet_value pvf ON pvf."productVariantId" = pv.id
              WHERE pv."productId" = p.id AND pv."deletedAt" IS NULL
                AND pvf."facetValueId" = ANY(${ref}::int[])))`);
    }
    if (filter.characteristics) parts.push(...typedConditionsSql(filter.characteristics, params));
    if (filter.namePart) {
        parts.push(`EXISTS (SELECT 1 FROM product_translation pt WHERE pt."baseId" = p.id
            AND strpos(lower(pt."name"), lower(${params.add(filter.namePart)})) > 0)`);
    }
    if (filter.productIds) parts.push(`p.id = ANY(${params.add(filter.productIds)}::int[])`);
    return parts.join(' AND ');
};

// Rules that still count from `fromDay` on, with their start clipped to it.
export function activeRules(rules: readonly ProductRuleRow[], fromDay: string): ProductRuleRow[] {
    return rules
        .filter(rule => rule.validTo === null || rule.validTo > fromDay)
        .map(rule => ({ ...rule, validFrom: rule.validFrom < fromDay ? fromDay : rule.validFrom }));
}

const EMPTY_RANGE = 'SELECT NULL::int AS "productId", NULL::datemultirange AS mr WHERE false';

// CTE list (no WITH) ending in `eff_range("productId","validFrom","validTo")`: the effective product periods of the rules,
// included periods minus excluded periods per product. Shared by the preview and the rebuild; the search backend is never used.
export function effectiveRangeCte(
    rules: readonly ProductRuleRow[],
    fromDay: string,
    params: SqlParams,
): string {
    const ctes: string[] = [];
    const sides: Record<'inc' | 'exc', string[]> = { inc: [], exc: [] };
    activeRules(rules, fromDay).forEach((rule, index) => {
        const name = `rule_${index}`;
        ctes.push(`${name} AS (SELECT p.id AS "productId",
            daterange(${params.add(rule.validFrom)}::date, ${params.add(rule.validTo)}::date) AS rng
            FROM product p WHERE ${filterConditionSql(rule.filter, params)})`);
        sides[rule.exclude ? 'exc' : 'inc'].push(`SELECT * FROM ${name}`);
    });
    const agg = (side: string[]): string =>
        side.length === 0
            ? EMPTY_RANGE
            : `SELECT "productId", range_agg(rng) AS mr FROM (${side.join(' UNION ALL ')}) u GROUP BY "productId"`;
    ctes.push(`inc AS (${agg(sides.inc)})`, `exc AS (${agg(sides.exc)})`);
    ctes.push(`eff AS (SELECT inc."productId", inc.mr - COALESCE(exc.mr, '{}'::datemultirange) AS mr
        FROM inc LEFT JOIN exc USING ("productId"))`);
    ctes.push(`eff_range AS (SELECT eff."productId", lower(s) AS "validFrom", upper(s) AS "validTo"
        FROM eff CROSS JOIN LATERAL unnest(eff.mr) s WHERE NOT isempty(s))`);
    return ctes.join(',\n');
}

// Where a materialized range lives: a territory's own range or the controlled range of a channel.
export interface RangeTable {
    table: string;
    owner: string;
}

export const TERRITORY_RANGE: RangeTable = {
    table: 'territory_product_range',
    owner: 'territoryId',
};
export const CONTROL_RANGE: RangeTable = {
    table: 'territory_product_control_range',
    owner: 'channelId',
};

// The range as it will be after a change from `dayRef`: the stored periods before it (clipped) plus the new ones.
export function finalRangeCte(
    ownerRef: string,
    dayRef: string,
    target: RangeTable = TERRITORY_RANGE,
): string {
    return `final_range AS (
        SELECT "productId", "validFrom",
               CASE WHEN "validTo" IS NULL OR "validTo" > ${dayRef}::date THEN ${dayRef}::date ELSE "validTo" END AS "validTo"
        FROM ${target.table} WHERE "${target.owner}" = ${ownerRef} AND "validFrom" < ${dayRef}::date
        UNION ALL SELECT "productId", "validFrom", "validTo" FROM eff_range)`;
}

// One row per member period crossed with a range period; `range` is a table or CTE with productId, validFrom, validTo.
export const pairsSelectSql = (range: string, territoryRef: string, extraWhere = ''): string =>
    `SELECT m."counterpartyId", m."territoryId", m."channelId", r."productId",
            lower(x.i) AS "validFrom", upper(x.i) AS "validTo"
     FROM territory_member m
     JOIN ${range} r ON daterange(m."validFrom", m."validTo") && daterange(r."validFrom", r."validTo")
     CROSS JOIN LATERAL (SELECT daterange(m."validFrom", m."validTo") * daterange(r."validFrom", r."validTo") AS i) x
     WHERE m."territoryId" = ${territoryRef}${extraWhere}`;

// Only pairs that are current or future count toward the pair limit; closed history is kept but free.
export const countedPairSql = (alias: string): string =>
    `(${alias}."validTo" IS NULL OR ${alias}."validTo" > CURRENT_DATE)`;
