import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { ApprovalBodyOptions, ApprovalKind, ApprovalKindLoad } from './approval-kind';
import {
    CreditFactsService,
    OVER_LIMIT_PLACEMENT_SQL,
    PREPAYMENT_PLACEMENT_SQL,
    UNPAID_SQL,
} from './credit-facts.service';
import { buildCreditRequestBody } from './credit-request-body';
import { CREDIT_SKIP_REASON } from './order-credit-guard.service';
import { CREDIT_APPROVAL_TYPE } from './types';
import type { CreditFacts } from './types';

@Injectable()
export class CreditApprovalKind implements ApprovalKind {
    readonly approvalType = CREDIT_APPROVAL_TYPE;

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly factsService: CreditFactsService,
    ) {}

    async load(ctx: RequestContext, orderId: number | string): Promise<ApprovalKindLoad> {
        const loaded = await this.factsService.load(ctx, orderId);
        if (!loaded.required) return loaded;
        return { ...loaded, orderUuid: loaded.facts.orderUuid };
    }

    buildBody(facts: CreditFacts, version: number, options: ApprovalBodyOptions): object {
        return buildCreditRequestBody(facts, version, options);
    }

    async findUnrequested(ctx: RequestContext, limit: number): Promise<number[]> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."customFieldsUuid" IS NOT NULL
                AND o."customFieldsApprovalstate" <> 'NEEDS_MANAGER_DECISION'
                AND o."updatedAt" < now() - interval '5 minutes'
                AND (${OVER_LIMIT_PLACEMENT_SQL}
                     OR (${PREPAYMENT_PLACEMENT_SQL} AND ${UNPAID_SQL})
                     OR EXISTS (SELECT 1 FROM integration_outbox e
                                 WHERE e.event_type = 'order.confirmed' AND e.status = 'skipped' AND e.last_error = $2
                                   AND e.payload ->> 'orderId' = o.id::text))
                AND NOT EXISTS (SELECT 1 FROM external_approval_request r
                                 WHERE r."orderUuid"::text = o."customFieldsUuid"
                                   AND r."approvalType" = $1)
              ORDER BY o."updatedAt" ASC LIMIT ${Math.floor(limit)}`,
            [CREDIT_APPROVAL_TYPE, CREDIT_SKIP_REASON],
        );
        return rows.map(r => r.id);
    }
}
