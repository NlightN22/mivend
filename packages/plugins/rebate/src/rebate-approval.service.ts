import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateAgreementStatus } from './entities/rebate-agreement.entity';
import { canTransition } from './rebate-agreement-state';
import { RebateAgreementError, RebateAgreementService } from './rebate-agreement.service';
import { rebateLockKey } from './rebate-accrual.service';
import { validateDraft, type RebateAgreementDraft } from './rebate-agreement-validate';
import { RebateApprovalPort } from './rebate-approval.port';

export type RebateApprovalOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface RebateApprovalDecision {
    agreementUuid: string;
    version: number;
    outcome: RebateApprovalOutcome;
    approvalId?: string | null;
}

export type RebateApprovalDecisionResult = { applied: true } | { applied: false; reason: string };

interface AgreementRow extends RebateAgreementDraft {
    version: number;
    status: RebateAgreementStatus;
}

const DRAFT_SQL = `SELECT version, status, "partnerUuid", "templateUuid", currency, "periodFrom"::text AS "periodFrom",
        "periodTo"::text AS "periodTo", "settlementInterval", metric, scale,
        "limitAmount"::float8 AS "limitAmount", "goalCommitmentUuid", "goalAmount"::float8 AS "goalAmount"
    FROM rebate_agreement WHERE uuid = $1 LIMIT 1`;

// The only way an agreement leaves the draft: the request is queued and the status moves in one transaction.
@Injectable()
export class RebateApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly agreements: RebateAgreementService,
        private readonly port: RebateApprovalPort,
        private readonly accessScope: AccessScopeService,
    ) {}

    withAgreementLock<T>(
        ctx: RequestContext,
        agreementUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, rebateLockKey(agreementUuid), work);
    }

    async submit(ctx: RequestContext, agreementUuid: string): Promise<void> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) throw new RebateAgreementError('NO_ERP_ID');
        await this.withAgreementLock(ctx, agreementUuid, async txCtx => {
            const row = await this.load(txCtx, agreementUuid);
            if (!canTransition(row.status, 'checking') || !canTransition('checking', 'approval')) {
                throw new RebateAgreementError('BAD_TRANSITION');
            }
            const { rules } = await this.agreements.templateRules(txCtx, row.templateUuid);
            const issues = validateDraft(row, rules);
            if (issues.length > 0) throw new RebateAgreementError('INVALID', issues);
            await this.port.enqueue(txCtx, agreementUuid, initiatorErpId);
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_agreement SET status = 'approval', "updatedAt" = now() WHERE uuid = $1`,
                [agreementUuid],
            );
        });
    }

    // A refused agreement returns to the draft as the next version, so its next filing is a new document version.
    async applyDecision(
        ctx: RequestContext,
        input: RebateApprovalDecision,
    ): Promise<RebateApprovalDecisionResult> {
        return this.withAgreementLock(ctx, input.agreementUuid, async txCtx => {
            const [row] = await ctxQuery<Array<{ version: number; status: string }>>(
                this.connection,
                txCtx,
                `SELECT version, status FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                [input.agreementUuid],
            );
            if (!row) return { applied: false, reason: 'The agreement does not exist' };
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            if (row.status !== 'approval') {
                return { applied: false, reason: `The agreement is already ${row.status}` };
            }
            const approved = input.outcome === 'approved';
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_agreement
                    SET status = $2::varchar, version = CASE WHEN $2::varchar = 'draft' THEN version + 1 ELSE version END,
                        "approvalRequestId" = COALESCE($3::varchar, "approvalRequestId"), "updatedAt" = now()
                  WHERE uuid = $1`,
                [input.agreementUuid, approved ? 'active' : 'draft', input.approvalId ?? null],
            );
            return { applied: true };
        });
    }

    private async load(ctx: RequestContext, uuid: string): Promise<AgreementRow> {
        const [row] = await ctxQuery<AgreementRow[]>(this.connection, ctx, DRAFT_SQL, [uuid]);
        if (!row) throw new RebateAgreementError('NOT_FOUND');
        return row;
    }
}
