import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    RebateApprovalService,
    RebateRecipientChangeService,
    RebateOverlapService,
    RebateParticipationApprovalService,
    RebateProgramApprovalService,
    RebateSettlementApprovalService,
} from '@mivend/plugin-rebate';
import type { RebateApprovalOutcome } from '@mivend/plugin-rebate';

import { REBATE_OVERLAP_APPROVAL_TYPE } from './rebate-overlap-body';
import { REBATE_PARTICIPATION_APPROVAL_TYPE } from './rebate-participation-body';
import { REBATE_PROGRAM_APPROVAL_TYPE } from './rebate-program-body';
import { REBATE_SETTLEMENT_APPROVAL_TYPE } from './rebate-settlement-body';

export interface RebateDocumentRequest {
    documentUuid: string;
    documentVersion: number;
    requestBody: Record<string, unknown>;
}

export type RebateDocumentDecision =
    | { applied: true; invalidated?: string }
    | { applied: false; reason: string };

export interface RebateDocument {
    label: string;
    withLock<T>(ctx: RequestContext, work: (txCtx: RequestContext) => Promise<T>): Promise<T>;
    apply(
        ctx: RequestContext,
        outcome: RebateApprovalOutcome,
        approvalId: string | null,
        comment: string | null,
    ): Promise<RebateDocumentDecision>;
}

// The one outbox holds agreements, mass programs, rejoins, settlements and overlaps; this picks the owner of a row.
@Injectable()
export class RebateDocuments {
    constructor(
        private readonly agreements: RebateApprovalService,
        private readonly programs: RebateProgramApprovalService,
        private readonly settlements: RebateSettlementApprovalService,
        private readonly overlaps: RebateOverlapService,
        private readonly participations: RebateParticipationApprovalService,
        private readonly recipientChanges: RebateRecipientChangeService,
    ) {}

    of(request: RebateDocumentRequest): RebateDocument {
        const { documentUuid: uuid, documentVersion: version, requestBody } = request;
        if (requestBody.approvalType === REBATE_SETTLEMENT_APPROVAL_TYPE) {
            return {
                label: 'rebate settlement',
                withLock: (ctx, work) => this.settlements.withLock(ctx, uuid, work),
                apply: (ctx, outcome, _approvalId, comment) =>
                    this.settlements.applyDecision(ctx, {
                        settlementUuid: uuid,
                        version,
                        outcome,
                        comment,
                    }),
            };
        }
        if (requestBody.approvalType === REBATE_OVERLAP_APPROVAL_TYPE) {
            const partner = (requestBody.rebateOverlap as { partner: { id: string } }).partner.id;
            return {
                label: 'rebate overlap',
                withLock: (ctx, work) => this.overlaps.withPartnerLock(ctx, partner, work),
                apply: (ctx, outcome, approvalId) =>
                    this.overlaps.applyDecision(
                        ctx,
                        uuid,
                        outcome === 'returned' ? 'cancelled' : outcome,
                        approvalId,
                    ),
            };
        }
        if (requestBody.approvalType === REBATE_PARTICIPATION_APPROVAL_TYPE) {
            return {
                label: 'rebate participation',
                withLock: (ctx, work) => this.participations.withLock(ctx, uuid, work),
                apply: (ctx, outcome) =>
                    this.participations.applyDecision(ctx, {
                        participationUuid: uuid,
                        attempt: version,
                        outcome,
                    }),
            };
        }
        if (requestBody.approvalType === REBATE_PROGRAM_APPROVAL_TYPE) {
            const program = requestBody.rebateProgram as { participantScope: { version: number } };
            return {
                label: 'rebate program',
                withLock: (ctx, work) => this.programs.withProgramLock(ctx, uuid, work),
                apply: (ctx, outcome) =>
                    this.programs.applyDecision(ctx, {
                        programUuid: uuid,
                        version,
                        outcome,
                        scopeVersion: program.participantScope.version,
                    }),
            };
        }
        return {
            label: 'rebate agreement',
            // The id is the agreement itself, or a request to replace its recipient.
            withLock: async (ctx, work) => {
                const agreement = await this.recipientChanges.agreementOf(ctx, uuid);
                return this.agreements.withAgreementLock(ctx, agreement ?? uuid, work);
            },
            apply: async (ctx, outcome, approvalId) => {
                if (await this.recipientChanges.agreementOf(ctx, uuid)) {
                    return this.recipientChanges.decide(ctx, uuid, outcome === 'approved');
                }
                return this.agreements.applyDecision(ctx, {
                    agreementUuid: uuid,
                    version,
                    outcome,
                    approvalId,
                });
            },
        };
    }
}
