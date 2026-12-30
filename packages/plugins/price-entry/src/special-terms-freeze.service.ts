import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { DiscountGrantApplyService } from './discount-grant-apply.service';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { updateDocumentSet } from './grant-document-set';

export const COMMITMENT_NOT_FULFILLED_REASON = 'commitment-not-fulfilled';

const LINKED_SQL = `SELECT e.id, e."grantRequestId" FROM discount_registry_entry e
    JOIN contract_commitment m ON m.id = e."contractCommitmentId"
    WHERE m.uuid = $1 AND e.status = 'materialized' AND e."stoppedAt" IS NULL
      AND e."discountRuleId" IS NOT NULL AND e."grantRequestId" IS NOT NULL ORDER BY e.id LIMIT 100`;

type Action = 'freeze' | 'restore' | 'end';

// Suspends, restores or ends only the special terms given against one commitment; each registry row changes under its grant request lock.
@Injectable()
export class SpecialTermsFreezeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly grants: DiscountGrantApplyService,
    ) {}

    freeze(ctx: RequestContext, commitmentUuid: string): Promise<number> {
        return this.apply(ctx, commitmentUuid, 'freeze');
    }

    restore(ctx: RequestContext, commitmentUuid: string): Promise<number> {
        return this.apply(ctx, commitmentUuid, 'restore');
    }

    end(ctx: RequestContext, commitmentUuid: string): Promise<number> {
        return this.apply(ctx, commitmentUuid, 'end');
    }

    private async apply(ctx: RequestContext, uuid: string, action: Action): Promise<number> {
        const linked = await ctxQuery<Array<{ id: number; grantRequestId: string }>>(
            this.connection,
            ctx,
            LINKED_SQL,
            [uuid],
        );
        let changed = 0;
        for (const row of linked) {
            const done = await this.grants.withRequestLock(ctx, Number(row.grantRequestId), txCtx =>
                this.applyOne(txCtx, row.id, action),
            );
            if (done) changed += 1;
        }
        return changed;
    }

    private async applyOne(txCtx: RequestContext, id: number, action: Action): Promise<boolean> {
        const entries = this.connection.getRepository(txCtx, DiscountRegistryEntry);
        const entry = await entries.findOneOrFail({
            where: { id },
            lock: { mode: 'pessimistic_write' },
        });
        const now = new Date();
        const live = !entry.stoppedAt && entry.status === 'materialized' && !!entry.discountRuleId;
        if (!live || (entry.validTo && entry.validTo < now)) return false;
        const ruleId = String(entry.discountRuleId);
        if (action === 'end') {
            await updateDocumentSet(this.connection, txCtx, ruleId, { validTo: now });
            entry.stoppedAt = now;
            entry.stopReason = COMMITMENT_NOT_FULFILLED_REASON;
            entry.stoppedByName = null;
            entry.frozenAt = null;
        } else if (action === 'freeze') {
            if (entry.frozenAt) return false;
            await updateDocumentSet(this.connection, txCtx, ruleId, { frozenAt: now });
            entry.frozenAt = now;
        } else {
            if (!entry.frozenAt) return false;
            await updateDocumentSet(this.connection, txCtx, ruleId, { frozenAt: null });
            entry.frozenAt = null;
        }
        await entries.save(entry);
        return true;
    }
}
