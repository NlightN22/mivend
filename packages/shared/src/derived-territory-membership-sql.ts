// The counterparty view of the partner membership (#471 P3.2): the dated link meets the dated partner member.
// Intervals are [from, to); null = open. With a day placeholder only the rows valid on that day are returned.
export function derivedMembershipSql(dayParam?: string): string {
    const onDay = dayParam
        ? `AND pc."validFrom" <= ${dayParam}::date AND (pc."validTo" IS NULL OR pc."validTo" > ${dayParam}::date)
        AND ptm."validFrom" <= ${dayParam}::date AND (ptm."validTo" IS NULL OR ptm."validTo" > ${dayParam}::date)`
        : '';
    return `SELECT pc."counterpartyId", pc."partnerId", ptm."territoryId", ptm."channelId", ptm.kind,
        ptm.id AS "memberId", ptm.uuid AS "memberUuid",
        GREATEST(pc."validFrom", ptm."validFrom") AS "validFrom",
        CASE WHEN pc."validTo" IS NULL THEN ptm."validTo"
             WHEN ptm."validTo" IS NULL THEN pc."validTo"
             ELSE LEAST(pc."validTo", ptm."validTo") END AS "validTo"
    FROM partner_counterparty pc
    JOIN partner_territory_member ptm ON ptm."partnerId" = pc."partnerId"
    WHERE daterange(pc."validFrom", pc."validTo") && daterange(ptm."validFrom", ptm."validTo") ${onDay}`;
}
