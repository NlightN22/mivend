import { Injectable } from '@nestjs/common';
import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { OpenDeferredExposureService } from './open-deferred-exposure.service';

export interface PartnerCreditLimit {
    partnerId: number;
    limitRubles: number;
}

// The partner's limit decides the amount at an order; an empty figure is 0, no credit (ADR-008, #542).
@Injectable()
export class PartnerCreditExposureService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly openExposure: OpenDeferredExposureService,
    ) {}

    async limitFor(ctx: RequestContext, counterpartyId: ID): Promise<PartnerCreditLimit | null> {
        return this.readLimit(
            ctx,
            `SELECT p.id AS "partnerId", p."creditLimitAmount" AS "limit"
               FROM partner_counterparty l JOIN partner p ON p.id = l."partnerId"
              WHERE l."counterpartyId" = $1 AND l."validTo" IS NULL LIMIT 1`,
            counterpartyId,
        );
    }

    limitOfPartner(ctx: RequestContext, partnerId: number): Promise<PartnerCreditLimit | null> {
        return this.readLimit(
            ctx,
            `SELECT p.id AS "partnerId", p."creditLimitAmount" AS "limit" FROM partner p WHERE p.id = $1`,
            partnerId,
        );
    }

    private async readLimit(
        ctx: RequestContext,
        sql: string,
        id: ID,
    ): Promise<PartnerCreditLimit | null> {
        const [row] = await ctxQuery<Array<{ partnerId: number; limit: string | null }>>(
            this.connection,
            ctx,
            sql,
            [id],
        );
        if (!row) return null;
        const limitRubles = Number(row.limit ?? 0);
        return { partnerId: row.partnerId, limitRubles: limitRubles > 0 ? limitRubles : 0 };
    }

    // Per counterparty: the ERP balance (an overpayment counts as 0) plus its open orders not yet in the balance.
    async usedFor(ctx: RequestContext, partnerId: number, excludeOrderId: ID): Promise<number> {
        const rows = await ctxQueryBounded<{ id: number; balance: string | null }>(
            this.connection,
            ctx,
            `SELECT c.id, c."creditBalance" AS balance
               FROM partner_counterparty l JOIN counterparty c ON c.id = l."counterpartyId"
              WHERE l."partnerId" = $1 AND l."validTo" IS NULL ORDER BY c.id`,
            [partnerId],
        );
        let used = 0;
        for (const row of rows) {
            used +=
                Math.max(Number(row.balance), 0) +
                (await this.openExposure.sumUnconfirmedRubles(ctx, row.id, excludeOrderId));
        }
        return used;
    }
}
