import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { ApprovalBodyOptions, ApprovalKind, ApprovalKindLoad } from './approval-kind';
import {
    CreditFactsService,
    HELD_PAYMENT_ORDERS_SQL,
    OVER_LIMIT_PLACEMENT_SQL,
} from './credit-facts.service';
import { buildCreditRequestBody, creditSection } from './credit-request-body';
import { approvalCovers } from './credit-triggers';
import { CREDIT_SKIP_REASON } from './order-credit-guard.service';
import { BODY_AMOUNT_IS_CURRENT_SQL } from './request-amount.sql';
import { CREDIT_APPROVAL_TYPE } from './types';
import type { CreditApprovalBody, CreditFacts } from './types';

@Injectable()
export class CreditApprovalKind implements ApprovalKind {
    readonly approvalType = CREDIT_APPROVAL_TYPE;

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly factsService: CreditFactsService,
    ) {}

    async load(
        ctx: RequestContext,
        orderId: number | string,
        explicitPrepayment = false,
    ): Promise<ApprovalKindLoad> {
        const loaded = await this.factsService.load(ctx, orderId, explicitPrepayment);
        if (!loaded.required) return loaded;
        return { ...loaded, orderUuid: loaded.facts.orderUuid };
    }

    buildBody(facts: CreditFacts, version: number, options: ApprovalBodyOptions): object {
        return buildCreditRequestBody(facts, version, options);
    }

    async findUnrequested(ctx: RequestContext, limit: number): Promise<number[]> {
        return [
            ...(await this.findNeverRequested(ctx, limit)),
            ...(await this.findStale(ctx, limit)),
        ];
    }

    // Approved, still waiting for the ERP, and the order no longer fits the approval: it gets the next version.
    private async findStale(ctx: RequestContext, limit: number): Promise<number[]> {
        const rows = await ctxQuery<
            Array<{ id: number; current: boolean; credit: CreditApprovalBody['credit'] }>
        >(
            this.connection,
            ctx,
            `SELECT o.id, ${BODY_AMOUNT_IS_CURRENT_SQL} AS current, r."requestBody" -> 'credit' AS credit
               FROM external_approval_request r JOIN "order" o ON o.id = r."orderId"
              WHERE r."approvalType" = $1 AND r."cancelKey" IS NULL AND (r.outcome = 'approved' OR r.status = 'not-required')
                AND o.state <> 'Cancelled' AND o."customFieldsErporderid" IS NULL
                AND r.version = (SELECT max(m.version) FROM external_approval_request m
                                  WHERE m."orderUuid" = r."orderUuid" AND m."approvalType" = r."approvalType")
                AND EXISTS (SELECT 1 FROM integration_outbox e
                             WHERE e.event_type = 'order.confirmed' AND e.status = 'skipped' AND e.last_error = $2
                               AND e.payload ->> 'orderId' = o.id::text)
              ORDER BY o."updatedAt" ASC LIMIT ${Math.floor(limit)}`,
            [CREDIT_APPROVAL_TYPE, CREDIT_SKIP_REASON],
        );
        const stale: number[] = [];
        for (const row of rows) {
            const loaded = await this.factsService.load(ctx, row.id);
            if (
                loaded.required &&
                !(row.current && approvalCovers(row.credit, creditSection(loaded.facts)))
            ) {
                stale.push(row.id);
            }
        }
        return stale;
    }

    private async findNeverRequested(ctx: RequestContext, limit: number): Promise<number[]> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.id = ANY(ARRAY(
                      ${HELD_PAYMENT_ORDERS_SQL}
                      UNION
                      SELECT CASE WHEN e.payload ->> 'orderId' ~ '^[1-9][0-9]{0,8}$'
                                  THEN (e.payload ->> 'orderId')::int END
                        FROM integration_outbox e
                       WHERE e.event_type = 'order.confirmed' AND e.status = 'skipped' AND e.last_error = $2))
                AND o.state <> 'Cancelled' AND o."customFieldsUuid" IS NOT NULL
                AND o."customFieldsApprovalstate" <> 'NEEDS_MANAGER_DECISION'
                AND o."updatedAt" < now() - interval '5 minutes'
                AND (${OVER_LIMIT_PLACEMENT_SQL}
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
