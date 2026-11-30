import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { CreditFactsService } from './credit-facts.service';
import { CREDIT_APPROVAL_TYPE } from './types';

export const CREDIT_SKIP_REASON = 'waiting for a credit limit approval';

// Read-only: the live credit check right before the ERP; the request itself is queued by the sweep.
@Injectable()
export class OrderCreditGuardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: CreditFactsService,
    ) {}

    async blocksSend(ctx: RequestContext, orderId: number | string): Promise<boolean> {
        const loaded = await this.facts.load(ctx, orderId);
        if (!loaded.required) return loaded.managerDecision !== undefined;
        const [latest] = await ctxQuery<Array<{ outcome: string | null; withdrawn: boolean }>>(
            this.connection,
            ctx,
            `SELECT outcome, ("cancelKey" IS NOT NULL) AS withdrawn FROM external_approval_request
              WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [loaded.facts.orderUuid, CREDIT_APPROVAL_TYPE],
        );
        return !(latest?.withdrawn !== true && latest?.outcome === 'approved');
    }
}
