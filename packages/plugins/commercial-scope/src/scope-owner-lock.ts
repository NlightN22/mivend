import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { RebateApprovalService, RebateProgramApprovalService } from '@mivend/plugin-rebate';

// A rule that was approved owns its scope: the owner's lock is taken first, then the scope lock.
@Injectable()
export class ScopeOwnerLock {
    constructor(
        private readonly programs: RebateProgramApprovalService,
        private readonly agreements: RebateApprovalService,
    ) {}

    hold<T>(
        ctx: RequestContext,
        owner: { ownerType: string; ownerUuid: string },
        work: (txCtx: RequestContext, editable: boolean) => Promise<T>,
    ): Promise<T> {
        if (owner.ownerType === 'rebate-agreement') {
            return this.agreements.holdRules(ctx, owner.ownerUuid, work);
        }
        if (owner.ownerType !== 'rebate-program') return work(ctx, true);
        return this.programs.withProgramLock(ctx, owner.ownerUuid, async txCtx =>
            work(txCtx, await this.programs.rulesEditable(txCtx, owner.ownerUuid)),
        );
    }
}
