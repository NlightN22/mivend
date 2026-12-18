import { typedConditionsSql } from './typed-characteristics';
import type { ProductRuleFilter, ProductRuleRow } from './types';

export const PRODUCT_MANUFACTURER_COLUMN = 'customFieldsManufacturerid';

export class SqlParams {
    readonly values: unknown[] = [];

    add(value: unknown): string {
        this.values.push(value);
        return `$${this.values.length}`;
    }
}

export const filterConditionSql = (
    filter: ProductRuleFilter,
    params: SqlParams,
    includeDeleted = false,
): string => {
    const parts = includeDeleted ? ['TRUE'] : ['p."deletedAt" IS NULL'];
    const liveVariant = includeDeleted ? 'TRUE' : 'pv."deletedAt" IS NULL';
    if (filter.collectionIds) {
        parts.push(`EXISTS (SELECT 1 FROM product_variant pv
            JOIN collection_product_variants_product_variant cpv ON cpv."productVariantId" = pv.id
            WHERE pv."productId" = p.id AND ${liveVariant}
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
              WHERE pv."productId" = p.id AND ${liveVariant}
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
    includeDeleted = false,
): string {
    const ctes: string[] = [];
    const sides: Record<'inc' | 'exc', string[]> = { inc: [], exc: [] };
    if (rules.some(rule => rule.productScopeUuid)) {
        throw new Error('A pinned product scope rule must be resolved to its rows first');
    }
    activeRules(rules, fromDay).forEach((rule, index) => {
        const name = `rule_${index}`;
        ctes.push(`${name} AS (SELECT p.id AS "productId",
            daterange(${params.add(rule.validFrom)}::date, ${params.add(rule.validTo)}::date) AS rng
            FROM product p WHERE ${filterConditionSql(rule.filter, params, includeDeleted)})`);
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
