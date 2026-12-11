import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { clampSkip, clampTake, ctxQuery, toAlphaCurrency } from 'shared';

export interface ClientReturn {
    id: string;
    number: string;
    date: Date | null;
    amountMinor: number | null;
    currency: string | null;
    orderCode: string | null;
}

export interface ClientReturnPage {
    items: ClientReturn[];
    totalItems: number;
}

interface ReturnRow {
    id: number | string;
    number: string;
    date: Date | null;
    amountMinor: number | string | null;
    currency: string | null;
    orderCode: string | null;
}

const OWN_POSTED_RETURNS = `d.kind = 'customer-goods-return' AND d.posted AND NOT d."deletionMarked" AND NOT d."isDeleted"
    AND d."counterpartyId" = (SELECT c."erpId" FROM counterparty c WHERE c.id::text = $1)`;

// The order is linked by the document header (customer order, deal or basis), the first one that is an order of ours.
const PAGE_SQL = `
    SELECT d.id, d.number, d.date, d."totalAmountMinor" AS "amountMinor", d.currency, o.code AS "orderCode"
      FROM erp_sales_document d
      LEFT JOIN LATERAL (
        SELECT x.code FROM "order" x
         WHERE x."customFieldsErporderid" IN (d."customerOrderId", d."dealId", d."basisDocumentId")
         ORDER BY x.id LIMIT 1) o ON true
     WHERE ${OWN_POSTED_RETURNS}
     ORDER BY d.date DESC NULLS LAST, d.id DESC
     LIMIT $2 OFFSET $3`;

const COUNT_SQL = `SELECT count(*) AS total FROM erp_sales_document d WHERE ${OWN_POSTED_RETURNS}`;

// The customer's own returns from the ERP sales-document stream; the counterparty is the caller's, never a client argument.
@Injectable()
export class ClientReturnsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async forCounterparty(
        ctx: RequestContext,
        counterpartyId: string,
        options: { take?: number | null; skip?: number | null } = {},
    ): Promise<ClientReturnPage> {
        const take = clampTake(options.take ?? undefined);
        const skip = clampSkip(options.skip ?? undefined);
        const [{ total }] = await ctxQuery<Array<{ total: string }>>(
            this.connection,
            ctx,
            COUNT_SQL,
            [counterpartyId],
        );
        const rows =
            take === 0
                ? []
                : await ctxQuery<ReturnRow[]>(this.connection, ctx, PAGE_SQL, [
                      counterpartyId,
                      take,
                      skip,
                  ]);
        return {
            totalItems: Number(total),
            items: rows.map(r => ({
                id: String(r.id),
                number: r.number,
                date: r.date === null ? null : new Date(r.date),
                amountMinor: r.amountMinor === null ? null : Number(r.amountMinor),
                currency: r.currency === null ? null : toAlphaCurrency(r.currency),
                orderCode: r.orderCode,
            })),
        };
    }
}
