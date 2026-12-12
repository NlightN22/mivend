const NAME_LIMIT = 5;
const MANAGER_LIMIT = 10;
const TAX_ID_LIMIT = 10;

const FROM_OPEN_COUNTERPARTIES = `FROM "partner_counterparty" "l" JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId"`;

// `open` selects the partner's open links the caller sees; both lists are distinct and bounded.
export function partnerGroupIdsSql(open: string): string {
    return `ARRAY(SELECT NULLIF("c"."erpGroupLabel", '') ${FROM_OPEN_COUNTERPARTIES}
        WHERE ${open} AND NULLIF("c"."erpGroupLabel", '') IS NOT NULL)`;
}

export function partnerGroupNamesSql(open: string): string {
    return `ARRAY(SELECT DISTINCT COALESCE(NULLIF(g."name", ''), "c"."erpGroupLabel") AS "n" ${FROM_OPEN_COUNTERPARTIES}
        LEFT JOIN "counterparty_group_erp" g ON g."erpId" = "c"."erpGroupLabel"
        WHERE ${open} AND NULLIF("c"."erpGroupLabel", '') IS NOT NULL ORDER BY 1 LIMIT ${NAME_LIMIT})`;
}

// The ERP user ids the stream carries for the partner's counterparties (owner and team), named by the
// linked administrator, else the ERP user, else the stored id.
export function partnerErpManagersSql(open: string): string {
    return `ARRAY(SELECT DISTINCT COALESCE(
            NULLIF(btrim(concat_ws(' ', a."firstName", a."lastName")), ''), NULLIF(u."fullName", ''), s."id") AS "n"
        FROM (
            SELECT ids."id" ${FROM_OPEN_COUNTERPARTIES}
            LEFT JOIN "counterparty_erp" "m" ON "m"."erpId" = "c"."erpId"
            CROSS JOIN LATERAL (
                SELECT NULLIF(btrim("c"."managerErpId"), '') AS "id"
                UNION SELECT NULLIF(btrim("m"."managerId"), '')
                UNION SELECT NULLIF(btrim(v), '') FROM jsonb_array_elements_text(
                    CASE WHEN left(btrim(coalesce("m"."managerIds", '')), 1) = '['
                        THEN "m"."managerIds"::jsonb ELSE '[]'::jsonb END) v
            ) ids
            WHERE ${open}
        ) s
        LEFT JOIN "erp_user" u ON u."erpId" = s."id"
        LEFT JOIN "administrator" a ON a."id"::text = u."administratorId" AND a."deletedAt" IS NULL
        WHERE s."id" IS NOT NULL ORDER BY 1 LIMIT ${MANAGER_LIMIT})`;
}

// The distinct tax ids of the partner's open counterparties the caller sees, bounded.
export function partnerTaxIdsSql(open: string): string {
    return `ARRAY(SELECT DISTINCT btrim("c"."inn") AS "n" ${FROM_OPEN_COUNTERPARTIES}
        WHERE ${open} AND btrim(coalesce("c"."inn", '')) <> '' ORDER BY 1 LIMIT ${TAX_ID_LIMIT})`;
}
