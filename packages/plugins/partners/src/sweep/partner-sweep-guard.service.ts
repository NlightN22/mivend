import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import type { HeldPartner } from './partner-sweeps-plan';

const CPS = `(SELECT DISTINCT l."counterpartyId"::text FROM partner_counterparty l WHERE l."partnerId" = p.id)`;

const BLOCKERS = `SELECT p.id AS "partnerId", p.number AS "partnerNumber",
    COALESCE((SELECT array_agg(DISTINCT l."counterpartyId" ORDER BY l."counterpartyId") FROM partner_counterparty l WHERE l."partnerId" = p.id), '{}') AS "counterpartyIds",
    EXISTS (SELECT 1 FROM partner_counterparty l JOIN counterparty c ON c.id = l."counterpartyId"
             WHERE l."partnerId" = p.id AND c."isActive"
               AND NOT EXISTS (SELECT 1 FROM partner_counterparty o WHERE o."counterpartyId" = c.id AND o."validTo" IS NULL AND o."partnerId" <> p.id)) AS "activeCounterparty",
    EXISTS (SELECT 1 FROM "order" o WHERE (o."customFieldsCounterpartyid"::text IN ${CPS}
               OR o."customerId" IN (SELECT cu.id FROM customer cu WHERE cu."customFieldsCounterpartyid"::text IN ${CPS}))
             AND o."orderPlacedAt" IS NOT NULL AND o.state NOT IN ('Shipped', 'Delivered', 'Cancelled')) AS "openOrder",
    EXISTS (SELECT 1 FROM proforma_invoice i WHERE i."counterpartyId"::text IN ${CPS}
             AND i.status IN ('pending', 'issued')) AS "unpaidProforma"
  FROM partner p WHERE p.id = ANY($1::int[])`;

// Plain reads, independent of the evaluator that decides the sweep: a second look before any write.
@Injectable()
export class PartnerSweepGuardService {
    constructor(private readonly connection: TransactionalConnection) {}

    async activeAmong(ctx: RequestContext, counterpartyIds: number[]): Promise<number[]> {
        if (counterpartyIds.length === 0) return [];
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM counterparty WHERE id = ANY($1::int[]) AND "isActive" ORDER BY id`,
            [counterpartyIds],
        );
        return rows.map(r => r.id);
    }

    // Partners whose every open link is in the list: they become empty once the list is closed.
    async emptiedBy(ctx: RequestContext, counterpartyIds: number[]): Promise<number[]> {
        if (counterpartyIds.length === 0) return [];
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT DISTINCT l."partnerId" AS id FROM partner_counterparty l
               JOIN partner p ON p.id = l."partnerId" AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
              WHERE l."validTo" IS NULL AND l."counterpartyId" = ANY($1::int[])
                AND NOT EXISTS (SELECT 1 FROM partner_counterparty o WHERE o."partnerId" = l."partnerId"
                                  AND o."validTo" IS NULL AND NOT (o."counterpartyId" = ANY($1::int[])))
              ORDER BY 1`,
            [counterpartyIds],
            counterpartyIds.length,
        );
        return rows.map(r => r.id);
    }

    async held(ctx: RequestContext, partnerIds: number[]): Promise<HeldPartner[]> {
        if (partnerIds.length === 0) return [];
        const rows = await ctxQuery<
            Array<{
                partnerId: number;
                partnerNumber: string;
                counterpartyIds: number[];
                activeCounterparty: boolean;
                openOrder: boolean;
                unpaidProforma: boolean;
            }>
        >(this.connection, ctx, BLOCKERS, [partnerIds]);
        return rows
            .map(r => ({
                partnerId: r.partnerId,
                partnerNumber: r.partnerNumber,
                counterpartyIds: r.counterpartyIds,
                reasons: [
                    r.activeCounterparty && 'active-counterparty',
                    r.openOrder && 'open-order',
                    r.unpaidProforma && 'unpaid-proforma',
                ].filter((x): x is string => Boolean(x)),
            }))
            .filter(b => b.reasons.length > 0)
            .sort((a, b) => a.partnerId - b.partnerId);
    }
}
