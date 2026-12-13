const current = (alias: string, day: string): string =>
    `"${alias}"."validFrom" <= ${day} AND ("${alias}"."validTo" IS NULL OR "${alias}"."validTo" > ${day})`;

// Derived owner of a partner (docs/access-control.md, "Partner account owner"); partnerId is an outer-row SQL expression.
// The aliases oa, sp, ptm, t, ta are taken inside.
export function partnerOwnerSql(partnerId: string, day = 'CURRENT_DATE'): string {
    return `(CASE WHEN EXISTS (SELECT 1 FROM "partner_owner_assignment" "oa"
            WHERE "oa"."partnerId" = ${partnerId} AND ${current('oa', day)})
        THEN (SELECT "sp"."administratorId" FROM "partner_owner_assignment" "oa"
            JOIN "staff_position" "sp" ON "sp"."id" = "oa"."positionId"
            WHERE "oa"."partnerId" = ${partnerId} AND ${current('oa', day)} LIMIT 1)
        ELSE (SELECT COALESCE("ta"."administratorId", "t"."headAdministratorId")
            FROM "partner_territory_member" "ptm"
            JOIN "territory" "t" ON "t"."id" = "ptm"."territoryId"
            LEFT JOIN "territory_assignee" "ta" ON "ta"."territoryId" = "t"."id" AND ${current('ta', day)}
            WHERE "ptm"."partnerId" = ${partnerId} AND "ptm"."kind" = 'primary' AND ${current('ptm', day)}
            ORDER BY "ptm"."validFrom", "ptm"."channelId", "ptm"."id" LIMIT 1)
        END)`;
}
