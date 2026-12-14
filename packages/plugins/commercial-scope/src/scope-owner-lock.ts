import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { DocumentScopeOwnerService, SCOPED_DOCUMENT_TYPES } from '@mivend/plugin-price-entry';
import { RebateApprovalService, RebateProgramApprovalService } from '@mivend/plugin-rebate';

import type { SubjectType } from './types';

export interface ScopeOwnerRef {
    ownerType: string;
    ownerUuid: string;
    purpose?: string;
}

const isDocument = (ownerType: string): boolean =>
    (SCOPED_DOCUMENT_TYPES as readonly string[]).includes(ownerType);

// A rule that was approved owns its scope: the owner's lock is taken first, then the scope lock.
@Injectable()
export class ScopeOwnerLock {
    constructor(
        private readonly programs: RebateProgramApprovalService,
        private readonly documents: DocumentScopeOwnerService,
        private readonly agreements: RebateApprovalService,
    ) {}

    // Pricing reads a document's scope per counterparty, so no other subject may be saved for it.
    accepts(ownerType: string, subjectType: SubjectType): boolean {
        return !isDocument(ownerType) || subjectType === 'counterparty';
    }

    hold<T>(
        ctx: RequestContext,
        owner: ScopeOwnerRef,
        work: (txCtx: RequestContext, editable: boolean) => Promise<T>,
    ): Promise<T> {
        if (owner.ownerType === 'rebate-agreement') {
            return this.agreements.holdRules(ctx, owner.ownerUuid, work);
        }
        if (owner.ownerType === 'rebate-program') {
            return this.programs.withProgramLock(ctx, owner.ownerUuid, async txCtx =>
                work(txCtx, await this.programs.rulesEditable(txCtx, owner.ownerUuid)),
            );
        }
        // A marketing activity is filed as it is created, so its scope is only attached then.
        if (owner.ownerType === 'special-terms' && (owner.purpose ?? 'main') === 'main') {
            return this.documents.withDraftLock(ctx, owner.ownerUuid, work);
        }
        // An owner type nobody answers for is closed.
        return work(ctx, false);
    }
}
