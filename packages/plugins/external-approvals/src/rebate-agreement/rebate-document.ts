import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { RebateApprovalService, RebateProgramApprovalService } from '@mivend/plugin-rebate';
import type { RebateApprovalOutcome } from '@mivend/plugin-rebate';

import { REBATE_PROGRAM_APPROVAL_TYPE } from './rebate-program-body';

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
    ): Promise<RebateDocumentDecision>;
}

// The one outbox holds agreements and mass programs; this picks the owner of a row.
@Injectable()
export class RebateDocuments {
    constructor(
        private readonly agreements: RebateApprovalService,
        private readonly programs: RebateProgramApprovalService,
    ) {}

    of(request: RebateDocumentRequest): RebateDocument {
        const { documentUuid: uuid, documentVersion: version, requestBody } = request;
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
