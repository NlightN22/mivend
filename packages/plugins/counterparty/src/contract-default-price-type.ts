import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// The price type a new contract starts with: the partner's, else the counterparty's own (a type without an external id cannot be stored on a contract and is skipped), else the default of its branch settings (else the global default branch); external id, null when none exists.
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
               JOIN price_type ppt ON ppt.id = pa."priceTypeId" AND ppt."isActive" = true AND ppt."externalId" IS NOT NULL
              WHERE pc."counterpartyId" = $1 AND pc."validTo" IS NULL LIMIT 1),
            (SELECT cpt."priceTypeId" FROM customer cu JOIN customer_price_type cpt ON cpt."customerId"::text = cu.id::text
               JOIN price_type opt ON opt.id = cpt."priceTypeId" AND opt."isActive" = true AND opt."externalId" IS NOT NULL
              WHERE cu."customFieldsCounterpartyid"::text = $1::text ORDER BY cpt.id LIMIT 1),
            (SELECT bpt.id FROM price_type bpt WHERE bpt."isActive" = true AND bpt.id::text = COALESCE(
                (SELECT bs."defaultPriceTypeId" FROM branch_settings bs JOIN counterparty c ON c."branchId" = bs."branchId" WHERE c.id = $1),
                (SELECT bs."defaultPriceTypeId" FROM branch_settings bs
                  WHERE bs."branchId" = (SELECT gs."customFieldsDefaultbranchid" FROM global_settings gs LIMIT 1))))
        ) LIMIT 1`,
        [counterpartyId],
    );
    return row?.externalId ?? null;
}
