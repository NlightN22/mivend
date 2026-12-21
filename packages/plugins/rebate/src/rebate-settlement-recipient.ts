import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateReviewError } from './rebate-review-error';
import { liveContractSql } from './signed-documents/rebate-contract-cuts';

// A named recipient (the columns of `alias`) that no longer has an open link to the partner.
export const recipientLeftSql = (alias: string): string =>
    `(${alias}."recipientCounterpartyId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
        WHERE p.uuid = ${alias}."partnerUuid" AND pc."counterpartyId" = ${alias}."recipientCounterpartyId" AND pc."validFrom" <= current_date
          AND (pc."validTo" IS NULL OR pc."validTo" > current_date)))`;

// A named recipient that is no longer a counterparty of the partner is never replaced here; the settlement waits for a new approval.
export async function recipientLeftPartner(
    connection: TransactionalConnection,
    ctx: RequestContext,
    settlementUuid: string,
): Promise<boolean> {
    const rows = await ctxQuery<unknown[]>(
        connection,
        ctx,
        `SELECT 1 FROM (SELECT COALESCE(a."partnerUuid", x."partnerUuid") AS "partnerUuid",
                              COALESCE(a."recipientCounterpartyId", x."recipientCounterpartyId") AS "recipientCounterpartyId"
                         FROM rebate_settlement s
                         LEFT JOIN rebate_agreement a ON s."programUuid" IS NULL AND a.uuid = s."agreementUuid"
                         LEFT JOIN rebate_program_participation x ON s."programUuid" IS NOT NULL AND x.uuid = s."agreementUuid"
                        WHERE s.uuid = $1) o
          WHERE ${recipientLeftSql('o')} LIMIT 1`,
        [settlementUuid],
    );
    return rows.length > 0;
}

// Applies to agreements with a covered contracts list: the payout waits while the recipient has no live customer contract.
export async function recipientWithoutContract(
    connection: TransactionalConnection,
    ctx: RequestContext,
    settlementUuid: string,
): Promise<boolean> {
    const rows = await ctxQuery<unknown[]>(
        connection,
        ctx,
        `SELECT 1 FROM rebate_settlement s JOIN rebate_agreement a ON a.uuid = s."agreementUuid"
          WHERE s.uuid = $1 AND s."programUuid" IS NULL AND a."recipientCounterpartyId" IS NOT NULL
            AND EXISTS (SELECT 1 FROM rebate_agreement_contract c WHERE c."agreementUuid" = a.uuid)
            AND NOT EXISTS (SELECT 1 FROM contract k WHERE k."counterpartyId" = a."recipientCounterpartyId"::text
                              AND k."isCustomerContract" IS TRUE AND ${liveContractSql('k', 'current_date')}) LIMIT 1`,
        [settlementUuid],
    );
    return rows.length > 0;
}

export async function assertRecipientInPartner(
    connection: TransactionalConnection,
    ctx: RequestContext,
    settlementUuid: string,
): Promise<void> {
    if (await recipientLeftPartner(connection, ctx, settlementUuid)) {
        throw new RebateReviewError('RECIPIENT_LEFT_PARTNER');
    }
    if (await recipientWithoutContract(connection, ctx, settlementUuid)) {
        throw new RebateReviewError('RECIPIENT_NO_CONTRACT');
    }
}
