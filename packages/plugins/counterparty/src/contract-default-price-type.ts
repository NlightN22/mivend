import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// The price type a new contract starts with: the partner's, else the counterparty's own, else wholesale; external id, null when none exists.
export async function defaultPriceTypeExternalId(
    connection: TransactionalConnection,
    ctx: RequestContext,
    counterpartyId: number,
): Promise<string | null> {
    const [row] = await ctxQuery<Array<{ externalId: string | null }>>(
        connection,
        ctx,
        `SELECT pt."externalId" FROM price_type pt WHERE pt."isActive" = true AND pt."externalId" IS NOT NULL AND pt.id = COALESCE(
            (SELECT pa."priceTypeId" FROM partner_counterparty pc JOIN partner pa ON pa.id = pc."partnerId"
               JOIN price_type ppt ON ppt.id = pa."priceTypeId" AND ppt."isActive" = true
              WHERE pc."counterpartyId" = $1 AND pc."validTo" IS NULL LIMIT 1),
            (SELECT cpt."priceTypeId" FROM customer cu JOIN customer_price_type cpt ON cpt."customerId"::text = cu.id::text
              WHERE cu."customFieldsCounterpartyid"::text = $1::text ORDER BY cpt.id LIMIT 1),
            (SELECT wpt.id FROM price_type wpt WHERE wpt."isActive" = true AND upper(wpt.code) = 'WHOLESALE' LIMIT 1)
        ) LIMIT 1`,
        [counterpartyId],
    );
    return row?.externalId ?? null;
}
