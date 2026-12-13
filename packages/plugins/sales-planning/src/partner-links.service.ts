import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { type LinkWindow, unitMembership } from './partner-unit';
import type { Membership } from './membership-days';

export const MAX_LINK_ROWS = 100_000;

// The counterparties of partners by the dated link: what turns a partner line into the units a fact is read for.
@Injectable()
export class PartnerLinksService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Links that touch the period (both ends dates, the end inclusive); a counterparty without an ERP id has no fact.
    async links(
        ctx: RequestContext,
        partnerUuids: readonly string[],
        period: { from: string; to: string },
    ): Promise<LinkWindow[]> {
        if (partnerUuids.length === 0) return [];
        return ctxQueryBounded<LinkWindow>(
            this.connection,
            ctx,
            `SELECT p."uuid"::text AS "partnerUuid", c."erpId", pc."validFrom"::text AS "from", pc."validTo"::text AS "to"
             FROM partner_counterparty pc
             JOIN partner p ON p."id" = pc."partnerId"
             JOIN counterparty c ON c."id" = pc."counterpartyId"
             WHERE p."uuid" = ANY($1::uuid[]) AND c."erpId" IS NOT NULL AND c."erpId" <> ''
               AND pc."validFrom" <= $3::date AND (pc."validTo" IS NULL OR pc."validTo" > $2::date)`,
            [[...partnerUuids], period.from, period.to],
            MAX_LINK_ROWS,
        );
    }

    // Plans without a territory: a unit counts on the days its counterparty is linked to the partner.
    async membership(
        ctx: RequestContext,
        partnerUuids: readonly string[],
        period: { from: string; to: string },
    ): Promise<Membership> {
        return unitMembership(await this.links(ctx, partnerUuids, period), null);
    }
}
