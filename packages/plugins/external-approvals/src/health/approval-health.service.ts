import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import {
    PROBLEM_LIST_LIMIT,
    WAITING_THRESHOLD_SECONDS,
    shapeApprovalHealth,
} from './approval-health-shaping';
import type {
    ApprovalHealth,
    ApprovalProblemRow,
    RequestStatusRow,
    ResultStatusRow,
} from './approval-health-shaping';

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
    ) p ORDER BY since LIMIT $1
`;

@Injectable()
export class ApprovalHealthService {
    constructor(private readonly connection: TransactionalConnection) {}

    async getHealth(ctx: RequestContext): Promise<ApprovalHealth> {
        const [requestRows, resultRows, waiting, problemRows] = await Promise.all([
            // unbounded-ok: GROUP BY over the closed request status and outcome sets
            ctxQuery<RequestStatusRow[]>(
                this.connection,
                ctx,
                `SELECT status, outcome, COUNT(*)::int AS count FROM external_approval_request GROUP BY status, outcome`,
            ),
            // unbounded-ok: GROUP BY over the closed result status set
            ctxQuery<ResultStatusRow[]>(
                this.connection,
                ctx,
                `SELECT status, COUNT(*)::int AS count FROM external_approval_result GROUP BY status`,
            ),
            // unbounded-ok: single MIN aggregate row
            ctxQuery<Array<{ seconds: number | null }>>(
                this.connection,
                ctx,
                `SELECT EXTRACT(EPOCH FROM now() - MIN(COALESCE("sentAt", "createdAt")))::int AS seconds
                   FROM external_approval_request WHERE status = 'accepted'`,
            ),
            // unbounded-ok: the SQL carries LIMIT $1
            ctxQuery<ApprovalProblemRow[]>(this.connection, ctx, PROBLEMS_SQL, [
                PROBLEM_LIST_LIMIT + 1,
                WAITING_THRESHOLD_SECONDS,
            ]),
        ]);
        return shapeApprovalHealth({
            requestRows,
            resultRows,
            oldestWaitingSeconds: waiting[0]?.seconds ?? null,
            problemRows,
        });
    }
}
