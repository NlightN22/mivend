import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    RebateApprovalService,
    RebateProgramApprovalService,
    RebateSettlementApprovalService,
} from '@mivend/plugin-rebate';
import type { RebateApprovalOutcome } from '@mivend/plugin-rebate';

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

// The one outbox holds agreements, mass programs and settlements; this picks the owner of a row.
@Injectable()
export class RebateDocuments {
    constructor(
        private readonly agreements: RebateApprovalService,
        private readonly programs: RebateProgramApprovalService,
        private readonly settlements: RebateSettlementApprovalService,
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
            withLock: (ctx, work) => this.agreements.withAgreementLock(ctx, uuid, work),
            apply: (ctx, outcome, approvalId) =>
                this.agreements.applyDecision(ctx, {
                    agreementUuid: uuid,
                    version,
                    outcome,
                    approvalId,
                }),
        };
    }
}
