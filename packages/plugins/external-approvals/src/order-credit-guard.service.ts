import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { CreditFactsService } from './credit-facts.service';
import { BODY_AMOUNT_IS_CURRENT_SQL } from './request-amount.sql';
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
        const [latest] = await ctxQuery<
            Array<{ outcome: string | null; status: string; withdrawn: boolean; current: boolean }>
        >(
            this.connection,
            ctx,
            `SELECT outcome, status, ("cancelKey" IS NOT NULL) AS withdrawn,
                    ${BODY_AMOUNT_IS_CURRENT_SQL} AS current FROM external_approval_request
              WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [loaded.facts.orderUuid, CREDIT_APPROVAL_TYPE],
        );
        const released =
            latest?.withdrawn === false &&
            (latest.outcome === 'approved' || (latest.status === 'not-required' && latest.current));
        return !released;
    }
}
