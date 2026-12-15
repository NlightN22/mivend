import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateAgreementStatus } from './entities/rebate-agreement.entity';
import { canTransition } from './rebate-agreement-state';
import { RebateAgreementError, RebateAgreementService } from './rebate-agreement.service';
import { termsFor } from './rebate-assortment';
import { rebateLockKey } from './rebate-basis';
import { validateDraft, type RebateAgreementDraft } from './rebate-agreement-validate';
import { RebateApprovalPort } from './rebate-approval.port';
import { RebateFactPort } from './rebate-fact-source';
import { overlappingRebate } from './rebate-live-overlap';
import { keepRecipient } from './rebate-recipient';
import { commitmentGoalIssues } from './templates/commitment-goal';
import { termIssues } from './templates/document-terms';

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
        "limitAmount"::float8 AS "limitAmount", "goalCommitmentUuid", "goalAmount"::float8 AS "goalAmount", assortment
    FROM rebate_agreement WHERE uuid = $1 LIMIT 1`;

// The only way an agreement leaves the draft: the request is queued and the status moves in one transaction.
@Injectable()
export class RebateApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly agreements: RebateAgreementService,
        private readonly port: RebateApprovalPort,
        private readonly accessScope: AccessScopeService,
        private readonly facts: RebateFactPort,
    ) {}

    // Every caller takes the partner lock first, then the agreement lock; both are re-entrant inside one transaction.
    withAgreementLock<T>(
        ctx: RequestContext,
        agreementUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return this.withPartnerLock(ctx, agreementUuid, txCtx =>
            this.lockAgreement(txCtx, agreementUuid, work),
        );
    }

    // Goods and counterparties are terms of the agreement, so they change only while it is a draft.
    holdRules<T>(
        ctx: RequestContext,
        agreementUuid: string,
        work: (txCtx: RequestContext, editable: boolean) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(
            this.connection,
            ctx,
            rebateLockKey(agreementUuid),
            async txCtx => {
                const [row] = await ctxQuery<Array<{ status: string }>>(
                    this.connection,
                    txCtx,
                    `SELECT status FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                    [agreementUuid],
                );
                return work(txCtx, !row || row.status === 'draft');
            },
        );
    }

    private lockAgreement<T>(
        ctx: RequestContext,
        agreementUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, rebateLockKey(agreementUuid), work);
    }

    private async withPartnerLock<T>(
        ctx: RequestContext,
        agreementUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        const [row] = await ctxQuery<Array<{ partnerUuid: string }>>(
            this.connection,
            ctx,
            `SELECT "partnerUuid" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [agreementUuid],
        );
        if (!row) throw new RebateAgreementError('NOT_FOUND');
        return withAggregateLock(this.connection, ctx, `rebate-partner:${row.partnerUuid}`, work);
    }

    // Number of a live rebate of the partner that would pay on the same turnover, or null. Same metric and period is always a clash;
    // any metric clashes when period, goods and counterparties overlap (#503, until the compatibility policy applies).
    private async overlapWith(ctx: RequestContext, agreementUuid: string): Promise<string | null> {
        const [same] = await ctxQuery<Array<{ number: string }>>(
            this.connection,
            ctx,
            `SELECT o.number FROM rebate_agreement a JOIN rebate_agreement o ON o."partnerUuid" = a."partnerUuid" AND o.metric = a.metric
                 AND o.uuid <> a.uuid AND o.status IN ('approval', 'active', 'suspended')
                 AND daterange(o."periodFrom", o."periodTo", '[]') && daterange(a."periodFrom", a."periodTo", '[]')
              WHERE a.uuid = $1 ORDER BY o.number LIMIT 1`,
            [agreementUuid],
        );
        if (same) return same.number;
        const [own] = await ctxQuery<Array<{ partnerUuid: string; from: string; to: string }>>(
            this.connection,
            ctx,
            `SELECT "partnerUuid", "periodFrom"::text AS "from", "periodTo"::text AS "to" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [agreementUuid],
        );
        if (!own) return null;
        return overlappingRebate(this.connection, ctx, this.facts, {
            owner: { kind: 'agreement', uuid: agreementUuid },
            partnerUuid: own.partnerUuid,
            periodFrom: own.from,
            periodTo: own.to,
        });
    }

    async submit(ctx: RequestContext, agreementUuid: string): Promise<void> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) throw new RebateAgreementError('NO_ERP_ID');
        await this.withPartnerLock(ctx, agreementUuid, txCtxP =>
            this.submitLocked(txCtxP, agreementUuid, initiatorErpId),
        );
    }

    private async submitLocked(
        ctx: RequestContext,
        agreementUuid: string,
        initiatorErpId: string,
    ): Promise<void> {
        await this.lockAgreement(ctx, agreementUuid, async txCtx => {
            const row = await this.load(txCtx, agreementUuid);
            if (!canTransition(row.status, 'checking') || !canTransition('checking', 'approval')) {
                throw new RebateAgreementError('BAD_TRANSITION');
            }
            const template = await this.agreements.templateRules(txCtx, row.templateUuid);
            const { rules } = template;
            const terms = termsFor(row.metric, template.terms);
            const issues = [
                ...validateDraft(row, rules),
                ...termIssues(row, terms),
                ...(await commitmentGoalIssues(this.connection, txCtx, row, terms)),
            ];
            if (issues.length > 0) throw new RebateAgreementError('INVALID', issues);
            const clash = await this.overlapWith(txCtx, agreementUuid);
            if (clash) throw new RebateAgreementError('OVERLAP', [clash]);
            const recipient = await keepRecipient(
                this.connection,
                txCtx,
                'rebate_agreement',
                agreementUuid,
                row.partnerUuid,
            );
            if (recipient === null) throw new RebateAgreementError('RECIPIENT_REQUIRED');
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
        return this.withPartnerLock(ctx, input.agreementUuid, txCtxP =>
            this.applyDecisionLocked(txCtxP, input),
        );
    }

    private async applyDecisionLocked(
        ctx: RequestContext,
        input: RebateApprovalDecision,
    ): Promise<RebateApprovalDecisionResult> {
        return this.lockAgreement(ctx, input.agreementUuid, async txCtx => {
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
            const approved =
                input.outcome === 'approved' &&
                (await this.overlapWith(txCtx, input.agreementUuid)) === null;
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
