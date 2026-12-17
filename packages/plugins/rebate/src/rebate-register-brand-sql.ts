const GOODS_SCOPE = (agreement: string): string =>
    `"s"."ownerType" = 'rebate-agreement' AND "s"."ownerUuid" = ${agreement}."uuid" AND "s"."purpose" = 'goods'`;

// Brands (manufacturer ids) the goods scope of the agreement includes by name.
export const agreementBrandIdsSql = (agreement: string): string =>
    `ARRAY(SELECT DISTINCT "bv" FROM "applicability_scope" "s"
        JOIN "scope_criterion" "c" ON "c"."scopeId" = "s"."id",
        jsonb_array_elements_text(CASE WHEN jsonb_typeof("c"."valueJson") = 'array' THEN "c"."valueJson"
            ELSE jsonb_build_array("c"."valueJson") END) AS "bv"
        WHERE ${GOODS_SCOPE(agreement)} AND "c"."sliceKey" = 'product.brand' AND "c"."operator" = 'in' AND NOT "c"."exclude")`;

// No goods scope, or one with no product criterion at all, covers every brand.
export const agreementWholeAssortmentSql = (agreement: string): string =>
    `NOT EXISTS (SELECT 1 FROM "applicability_scope" "s"
        JOIN "scope_criterion" "c" ON "c"."scopeId" = "s"."id"
        WHERE ${GOODS_SCOPE(agreement)} AND "c"."sliceKey" LIKE 'product.%')`;

export const agreementBrandNamesSql = (agreement: string): string =>
    `(SELECT string_agg("m"."name", ', ' ORDER BY "m"."name") FROM "manufacturer" "m"
        WHERE CAST("m"."id" AS text) = ANY(${agreementBrandIdsSql(agreement)}))`;
