const COUNTERPARTIES = `SELECT CAST(sc.id AS text) FROM counterparty sc
    WHERE sc."shortName" ILIKE :term OR sc."legalName" ILIKE :term OR sc.inn ILIKE :term`;

// A union of index lookups: an OR across the joined tables reads every order (seconds on a large table).
// The counterparty is the order's own, else the customer's, as in orderCounterpartyJoinSql.
export function orderSearchSql(orderAlias: string): string {
    return `"${orderAlias}"."id" IN (
        SELECT so.id FROM "order" so WHERE so.code ILIKE :codeTerm
        UNION SELECT so.id FROM "order" so
            WHERE so."customFieldsCounterpartyid" IN (${COUNTERPARTIES})
        UNION SELECT so.id FROM "order" so JOIN customer su ON su.id = so."customerId"
            WHERE su."phoneNumber" ILIKE :term
                OR (so."customFieldsCounterpartyid" IS NULL
                    AND su."customFieldsCounterpartyid" IN (${COUNTERPARTIES})))`;
}
