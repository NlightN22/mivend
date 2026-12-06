import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetApproval } from './entities/sales-slice-set-approval.entity';
import { setLockKey } from './slice-set.service';
import type { DecisionOutcome } from './types';

const MAX_COMMENT = 2_000;
export const SET_CHANGED_COMMENT = 'the set changed after the request';
export const SET_APPROVAL_ENDED_COMMENT = 'cancelled by the approvals service';

export type SliceSetDecisionResult =
    | { applied: true }
    | { applied: false; reason: 'not-pending' | 'stale-revision' | 'stale-content' };

// Results of the approvals service move a request, under the set lock.
@Injectable()
export class SliceSetApprovalDecisionService {
    constructor(private readonly connection: TransactionalConnection) {}

    async applyDecision(
        ctx: RequestContext,
        input: {
            approvalId: number;
            revision: number;
            outcome: DecisionOutcome;
            comment: string | null;
            decidedBy: string;
            auto: boolean;
        },
    ): Promise<SliceSetDecisionResult> {
        const found = await this.connection
            .getRepository(ctx, SalesSliceSetApproval)
            .findOneBy({ id: input.approvalId });
        if (!found) {
            throw new EntityNotFoundError('SalesSliceSetApproval', String(input.approvalId));
        }
        return withAggregateLock(this.connection, ctx, setLockKey(found.setId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesSliceSetApproval);
            const row = await repo.findOneByOrFail({ id: input.approvalId });
            if (row.status !== 'pending') return { applied: false, reason: 'not-pending' };
            if (row.revision !== input.revision) {
                return { applied: false, reason: 'stale-revision' };
            }
            const sets = this.connection.getRepository(txCtx, SalesSliceSet);
            const set = await sets.findOneByOrFail({ id: row.setId });
            row.decidedAt = new Date();
            row.decidedBy = input.decidedBy.slice(0, 250);
            row.auto = input.auto;
            const stale = input.outcome === 'approved' && set.contentVersion !== row.contentVersion;
            if (stale) {
                row.status = 'stale';
                row.comment = SET_CHANGED_COMMENT;
            } else {
                row.status = input.outcome === 'cancelled' ? 'returned' : input.outcome;
                const comment =
                    input.outcome === 'cancelled' ? SET_APPROVAL_ENDED_COMMENT : input.comment;
                row.comment = comment ? comment.slice(0, MAX_COMMENT) : null;
            }
            await repo.save(row);
            if (stale) return { applied: false, reason: 'stale-content' };
            if (row.status === 'approved') {
                set.status = 'approved';
                await sets.save(set);
            }
            return { applied: true };
        });
    }
}
