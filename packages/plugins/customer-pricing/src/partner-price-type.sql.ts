// Price type id held on the partner of the customer's counterparty (open link, active type); null when none is set.
export function partnerPriceTypeIdSql(customerIdExpr: string): string {
    return `(SELECT ppt.id
        FROM customer pcu
        JOIN partner_counterparty ppc ON ppc."counterpartyId"::text = pcu."customFieldsCounterpartyid"::text
            AND ppc."validTo" IS NULL
        JOIN partner ppa ON ppa.id = ppc."partnerId"
        JOIN price_type ppt ON ppt.id = ppa."priceTypeId" AND ppt."isActive" = true
        WHERE pcu.id::text = (${customerIdExpr})::text
        LIMIT 1)`;
}
