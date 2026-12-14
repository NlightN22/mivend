import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export type RecipientTable = 'rebate_agreement' | 'rebate_program_participation';

const OPEN_LINKS = `SELECT pc."counterpartyId" AS id FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
    WHERE p.uuid = $1 AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)`;

export async function isCounterpartyOfPartner(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
    counterpartyId: number,
): Promise<boolean> {
    const rows = await ctxQuery<unknown[]>(
        connection,
        ctx,
        `SELECT 1 FROM (${OPEN_LINKS}) link WHERE link.id = $2 LIMIT 1`,
        [partnerUuid, counterpartyId],
    );
    return rows.length > 0;
}

// A named recipient is never swapped for another; an empty one takes the partner's only counterparty. Null: not determined.
// Call it under the lock of the document.
export async function keepRecipient(
    connection: TransactionalConnection,
    ctx: RequestContext,
    table: RecipientTable,
    uuid: string,
    partnerUuid: string,
): Promise<number | null> {
    const [row] = await ctxQuery<Array<{ stored: number | null }>>(
        connection,
        ctx,
        `SELECT "recipientCounterpartyId" AS stored FROM ${table} WHERE uuid = $1 LIMIT 1`,
        [uuid],
    );
    const stored = row?.stored ?? null;
    if (stored !== null) {
        const linked = await isCounterpartyOfPartner(connection, ctx, partnerUuid, stored);
        return linked ? stored : null;
    }
    const links = await ctxQuery<Array<{ id: number }>>(
        connection,
        ctx,
        `SELECT DISTINCT link.id FROM (${OPEN_LINKS}) link LIMIT 2`,
        [partnerUuid],
    );
    if (links.length !== 1) return null;
    await ctxQuery(
        connection,
        ctx,
        `UPDATE ${table} SET "recipientCounterpartyId" = $2, "updatedAt" = now() WHERE uuid = $1`,
        [uuid, links[0].id],
    );
    return links[0].id;
}
