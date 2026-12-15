import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { ClientTermsReadService, OWN_COUNTERPARTY, SHOWN } from './client-terms-read.service';
import { documentRuleErpId } from './ladder-rules';
import {
    explainWinner,
    type PriceExplanation,
    type PublishedSource,
    type WinnerRow,
} from './price-explanation';
import { VariantWinnerService } from './variant-winner.service';

const MAX_INT4 = 2_147_483_647;

@Injectable()
export class PriceExplanationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly terms: ClientTermsReadService,
        private readonly variantWinners: VariantWinnerService,
    ) {}

    // The line must belong to an order of the caller's own counterparty; anything else, and a line without a stored trace, answers null.
    async forOrderLine(ctx: RequestContext, orderLineId: ID): Promise<PriceExplanation | null> {
        const lineId = String(orderLineId);
        if (!/^[1-9][0-9]{0,9}$/.test(lineId)) return null;
        if (Number(lineId) > MAX_INT4) return null;
        const counterparty = await this.terms.counterpartyOf(ctx);
        if (!counterparty) return null;
        const [winner] = await ctxQuery<WinnerRow[]>(
            this.connection,
            ctx,
            `SELECT t."kind", t."ruleId", t."percent", t."basePrice", t."storedUnitPrice"
               FROM order_line ol
               JOIN "order" o ON o."id" = ol."orderId"
               JOIN customer cu ON cu."id" = o."customerId"
               JOIN price_decision_trace t ON t."orderId" = o."id" AND t."orderLineId" = ol."id"
              WHERE ol."id" = $1::int
                AND COALESCE(o."customFieldsCounterpartyid", cu."customFieldsCounterpartyid")::text = $2
              ORDER BY t."confirmationNo" DESC LIMIT 1`,
            [lineId, counterparty],
        );
        if (!winner) return null;
        return explainWinner(winner, await this.shownSource(ctx, winner, counterparty));
    }

    // The price the caller sees now for the variant (their active cart line when it has one); no price for the caller answers null.
    async forVariant(ctx: RequestContext, variantId: ID): Promise<PriceExplanation | null> {
        const id = String(variantId);
        if (!/^[1-9][0-9]{0,9}$/.test(id) || Number(id) > MAX_INT4) return null;
        const counterparty = await this.terms.counterpartyOf(ctx);
        if (!counterparty) return null;
        const winner = await this.variantWinners.winnerFor(ctx, id);
        if (!winner) return null;
        return explainWinner(winner, await this.shownSource(ctx, winner, counterparty));
    }

    private async shownSource(
        ctx: RequestContext,
        winner: WinnerRow,
        counterparty: string,
    ): Promise<PublishedSource | null> {
        if (winner.kind !== 'grant' || !winner.ruleId) return null;
        const [source] = await ctxQuery<PublishedSource[]>(
            this.connection,
            ctx,
            `SELECT e."number", e."title", e."benefitType" FROM discount_registry_entry e
              WHERE e."ruleErpId" = $2 AND ${SHOWN} AND ${OWN_COUNTERPARTY}
              ORDER BY e."id" DESC LIMIT 1`,
            [counterparty, documentRuleErpId(winner.ruleId)],
        );
        return source ?? null;
    }
}
