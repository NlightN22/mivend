import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { ERROR_RESULT_STATUSES } from '../entities/external-approval-result.entity';

import {
    PROBLEM_LIST_LIMIT,
    RESULT_ERROR_WINDOW_SECONDS,
    WAITING_THRESHOLD_SECONDS,
    shapeApprovalHealth,
} from './approval-health-shaping';
import type {
    ApprovalHealth,
    ApprovalProblemRow,
    RequestStatusRow,
    ResultStatusRow,
} from './approval-health-shaping';

// The counts and the oldest waiting request include every kind; the problem list stays about order approvals.
// One bounded branch per problem kind; the outer query keeps the oldest rows and one extra as the truncation signal.
const PROBLEMS_SQL = `
    SELECT * FROM (
        (SELECT 'FAILED_REQUEST' AS kind, r."orderId", o.code AS "orderCode", r.number AS "requestNumber",
                r."httpStatus", NULL::text AS "reasonCode", r."lastError" AS detail, COALESCE(r."firstFailedAt", r."updatedAt") AS since
           FROM external_approval_request r JOIN "order" o ON o.id = r."orderId"
          WHERE r.status = 'failed' ORDER BY since LIMIT $1)
        UNION ALL
        (SELECT 'WAITING_TOO_LONG', r."orderId", o.code, r.number, NULL::int, NULL::text, NULL::text,
                COALESCE(r."sentAt", r."createdAt")
           FROM external_approval_request r JOIN "order" o ON o.id = r."orderId"
          WHERE r.status = 'accepted' AND COALESCE(r."sentAt", r."createdAt") < now() - make_interval(secs => $2)
          ORDER BY COALESCE(r."sentAt", r."createdAt") LIMIT $1)
        UNION ALL
        (SELECT 'NEEDS_MANAGER_DECISION', o.id, o.code, NULL, NULL::int, o."customFieldsApprovalreason", o."customFieldsApprovaldetail", o."updatedAt"
           FROM "order" o WHERE o."customFieldsApprovalstate" = 'NEEDS_MANAGER_DECISION' ORDER BY o."updatedAt" LIMIT $1)
    ) p ORDER BY since
`;

// Three branches of at most limit + 1 rows each; the helper adds the final LIMIT and checks this ceiling.
const PROBLEMS_CEILING = 3 * (PROBLEM_LIST_LIMIT + 1);

@Injectable()
export class ApprovalHealthService {
    constructor(private readonly connection: TransactionalConnection) {}

    async getHealth(ctx: RequestContext): Promise<ApprovalHealth> {
        const [requestRows, resultRows, errorRows, waiting, problemRows] = await Promise.all([
            ctxQueryBounded<RequestStatusRow>(
                this.connection,
                ctx,
                `SELECT status, outcome, COUNT(*)::int AS count FROM (
                    SELECT status, outcome FROM external_approval_request
                    UNION ALL SELECT status, outcome FROM external_plan_approval_request
                    UNION ALL SELECT status, outcome FROM external_plan_cancel_request
                    UNION ALL SELECT status, outcome FROM external_slice_set_request
                    UNION ALL SELECT status, outcome FROM external_transfer_approval_request
                    UNION ALL SELECT status, outcome FROM external_grant_approval_request
                    UNION ALL SELECT status, outcome FROM external_credit_term_approval_request
                    UNION ALL SELECT status, outcome FROM external_reservation_approval_request
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_territory_task_episode
                     WHERE "sendStatus" <> 'idle'
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_plan_review_task
                     WHERE "sendStatus" <> 'idle'
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_commitment_decision_task
                     WHERE "sendStatus" <> 'idle'
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_commitment_warning_task
                     WHERE "sendStatus" <> 'idle'
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_contract_term_task
                     WHERE "sendStatus" <> 'idle'
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_partner_followup_task
                    UNION ALL SELECT "sendStatus", NULL::text FROM external_signed_copy_notice_task
                     WHERE "sendStatus" <> 'idle') r
                  GROUP BY status, outcome`,
            ),
            ctxQueryBounded<ResultStatusRow>(
                this.connection,
                ctx,
                `SELECT status, COUNT(*)::int AS count FROM external_approval_result GROUP BY status`,
            ),
            ctxQueryBounded<{ count: number }>(
                this.connection,
                ctx,
                `SELECT COUNT(*)::int AS count FROM external_approval_result
                  WHERE status = ANY($1) AND "createdAt" >= now() - make_interval(secs => $2)`,
                [ERROR_RESULT_STATUSES, RESULT_ERROR_WINDOW_SECONDS],
            ),
            ctxQueryBounded<{ seconds: number | null }>(
                this.connection,
                ctx,
                `SELECT EXTRACT(EPOCH FROM now() - MIN(COALESCE("sentAt", "createdAt")))::int AS seconds
                   FROM (SELECT status, "sentAt", "createdAt" FROM external_approval_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_plan_approval_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_plan_cancel_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_slice_set_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_transfer_approval_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_grant_approval_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_credit_term_approval_request
                         UNION ALL SELECT status, "sentAt", "createdAt" FROM external_reservation_approval_request) r
                  WHERE status = 'accepted'`,
            ),
            ctxQueryBounded<ApprovalProblemRow>(
                this.connection,
                ctx,
                PROBLEMS_SQL,
                [PROBLEM_LIST_LIMIT + 1, WAITING_THRESHOLD_SECONDS],
                PROBLEMS_CEILING,
            ),
        ]);
        return shapeApprovalHealth({
            requestRows,
            resultRows,
            recentErrors: errorRows[0]?.count ?? 0,
            oldestWaitingSeconds: waiting[0]?.seconds ?? null,
            problemRows,
        });
    }
}
