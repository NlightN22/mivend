import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { keepRecipient } from '../rebate-recipient';
import { RebateFactPort } from '../rebate-fact-source';
import { partnerLockKey } from '../rebate-basis';
import { RebateOverlapApprovalPort } from './rebate-overlap-approval.port';
import { readOverlapItem } from './rebate-overlap-documents';
import { documentKey, OVERLAP_MODES, type OverlapMode } from './rebate-overlap-policy';
import { previewOverlap, type OverlapPreview } from './rebate-overlap-preview';
import {
    RebateOverlapError,
    type OverlapDocumentKind,
    type OverlapItem,
} from './rebate-overlap-types';

export interface OverlapRequestInput {
    partnerUuid: string;
    kind: OverlapDocumentKind;
    uuid: string;
    mode: OverlapMode;
    capPercent: number | null;
    priority: string[];
}

export type OverlapDecision = 'approved' | 'rejected' | 'cancelled';
export type OverlapDecisionResult = { applied: true } | { applied: false; reason: string };

const LIST_CEILING = 100;

// Filing and deciding an overlap approval; every writer takes the partner lock, the one accrual and settlement take.
@Injectable()
export class RebateOverlapService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly port: RebateOverlapApprovalPort,
        private readonly accessScope: AccessScopeService,
        private readonly facts: RebateFactPort,
    ) {}

    async preview(
        ctx: RequestContext,
        input: Pick<OverlapRequestInput, 'partnerUuid' | 'kind' | 'uuid'>,
    ): Promise<OverlapPreview> {
        await this.assertDocumentOfPartner(ctx, input);
        return previewOverlap(this.connection, ctx, this.facts, input);
    }

    async request(
        ctx: RequestContext,
        input: OverlapRequestInput,
        userId: number | null,
    ): Promise<string> {
        // Owner 2026-12-22: an overlap is forbidden outright; the filing is removed in the next step.
        if (input.partnerUuid) throw new RebateOverlapError('OVERLAP_FORBIDDEN');
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) throw new RebateOverlapError('NO_ERP_ID');
        return withAggregateLock(
            this.connection,
            ctx,
            partnerLockKey(input.partnerUuid),
            async txCtx => {
                await this.assertDocumentOfPartner(txCtx, input);
                await this.fixRecipient(txCtx, input);
                const set = await previewOverlap(this.connection, txCtx, this.facts, input);
                const capPercent = this.capOf(input, set);
                this.assertPolicy(input, set.items, capPercent);
                await this.assertNotOpen(txCtx, input.partnerUuid, set.items);
                const number = await this.numbering.next(txCtx, 'rebate-overlap');
                const [row] = await ctxQuery<Array<{ uuid: string }>>(
                    this.connection,
                    txCtx,
                    `INSERT INTO rebate_overlap_approval (uuid, number, "partnerUuid", status, mode, "capPercent", priority, items, currency, "totalPayout", "createdByUserId")
                 VALUES (gen_random_uuid(), $1, $2, 'approval', $3, $4, $5, $6, $7, $8, $9) RETURNING uuid`,
                    [
                        number,
                        input.partnerUuid,
                        input.mode,
                        capPercent,
                        JSON.stringify(input.priority),
                        JSON.stringify(set.items),
                        set.currency,
                        set.totalPayout,
                        userId,
                    ],
                );
                await this.port.enqueue(txCtx, row.uuid, initiatorErpId);
                return row.uuid;
            },
        );
    }

    // The recipient is a payout term set at filing; fixing it first keeps the fingerprint of the filed document the same.
    private async fixRecipient(ctx: RequestContext, input: OverlapRequestInput): Promise<void> {
        if (input.kind !== 'agreement') return;
        const recipient = await keepRecipient(
            this.connection,
            ctx,
            'rebate_agreement',
            input.uuid,
            input.partnerUuid,
        );
        if (recipient === null) throw new RebateOverlapError('RECIPIENT_REQUIRED');
    }

    // The ceiling of the total rate: the lower of the chosen cap and the template maximum of every document.
    private capOf(input: OverlapRequestInput, set: OverlapPreview): number | null {
        const caps = [input.capPercent, set.templateMaxRatePercent].filter(
            (c): c is number => c !== null,
        );
        return caps.length > 0 ? Math.min(...caps) : null;
    }

    private assertPolicy(
        input: OverlapRequestInput,
        items: OverlapItem[],
        capPercent: number | null,
    ): void {
        const keys = items.map(i => documentKey(i.kind, i.uuid));
        const capOk =
            input.capPercent === null || (input.capPercent > 0 && input.capPercent <= 100);
        const modeOk = OVERLAP_MODES.includes(input.mode);
        const capNeeded =
            input.mode === 'cap' && (input.capPercent === null || capPercent === null);
        const priorityOk = input.priority.every(k => keys.includes(k));
        if (!capOk || !modeOk || capNeeded || !priorityOk) {
            throw new RebateOverlapError('POLICY_INVALID');
        }
    }

    private async assertNotOpen(
        ctx: RequestContext,
        partnerUuid: string,
        items: OverlapItem[],
    ): Promise<void> {
        const [open] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT a.uuid FROM rebate_overlap_approval a
              WHERE a."partnerUuid" = $1 AND a.status = 'approval'
                AND EXISTS (SELECT 1 FROM jsonb_array_elements(a.items) i WHERE i->>'uuid' = ANY($2::text[])) LIMIT 1`,
            [partnerUuid, items.map(i => i.uuid)],
        );
        if (open) throw new RebateOverlapError('ALREADY_REQUESTED');
    }

    private async assertDocumentOfPartner(
        ctx: RequestContext,
        input: Pick<OverlapRequestInput, 'partnerUuid' | 'kind' | 'uuid'>,
    ): Promise<void> {
        if (input.kind === 'program') {
            if (!(await readOverlapItem(this.connection, ctx, 'program', input.uuid))) {
                throw new RebateOverlapError('NOT_FOUND');
            }
            return;
        }
        const [row] = await ctxQuery<Array<{ partnerUuid: string }>>(
            this.connection,
            ctx,
            `SELECT "partnerUuid" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [input.uuid],
        );
        if (!row || row.partnerUuid !== input.partnerUuid)
            throw new RebateOverlapError('NOT_FOUND');
    }

    withPartnerLock<T>(
        ctx: RequestContext,
        partnerUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, partnerLockKey(partnerUuid), work);
    }

    // The result of the external approval. A document changed since filing leaves the approval superseded, never approved.
    async applyDecision(
        ctx: RequestContext,
        overlapUuid: string,
        outcome: OverlapDecision,
        approvalId: string | null,
    ): Promise<OverlapDecisionResult> {
        const [found] = await ctxQuery<Array<{ partnerUuid: string }>>(
            this.connection,
            ctx,
            `SELECT "partnerUuid" FROM rebate_overlap_approval WHERE uuid = $1 LIMIT 1`,
            [overlapUuid],
        );
        if (!found) return { applied: false, reason: 'The overlap approval does not exist' };
        return withAggregateLock(this.connection, ctx, partnerLockKey(found.partnerUuid), txCtx =>
            this.decideLocked(txCtx, overlapUuid, outcome, approvalId),
        );
    }

    private async decideLocked(
        ctx: RequestContext,
        overlapUuid: string,
        outcome: OverlapDecision,
        approvalId: string | null,
    ): Promise<OverlapDecisionResult> {
        const [row] = await ctxQuery<
            Array<{ status: string; partnerUuid: string; items: OverlapItem[] }>
        >(
            this.connection,
            ctx,
            `SELECT status, "partnerUuid", items FROM rebate_overlap_approval WHERE uuid = $1 LIMIT 1`,
            [overlapUuid],
        );
        if (!row) return { applied: false, reason: 'The overlap approval does not exist' };
        if (row.status !== 'approval') {
            return { applied: false, reason: `The overlap approval is already ${row.status}` };
        }
        const status =
            outcome === 'approved' && !(await this.unchanged(ctx, row.items))
                ? 'superseded'
                : outcome;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_overlap_approval SET status = $2, "approvalRequestId" = COALESCE($3, "approvalRequestId"), "updatedAt" = now() WHERE uuid = $1`,
            [overlapUuid, status, approvalId],
        );
        if (status === 'approved')
            await this.supersedeOlder(ctx, row.partnerUuid, overlapUuid, row.items);
        return { applied: true };
    }

    private async unchanged(ctx: RequestContext, items: OverlapItem[]): Promise<boolean> {
        for (const item of items) {
            const now = await readOverlapItem(this.connection, ctx, item.kind, item.uuid);
            if (!now || now.stamp !== item.stamp) return false;
        }
        return true;
    }

    // One approved overlap governs a document: an older one that shares a document is replaced.
    private async supersedeOlder(
        ctx: RequestContext,
        partnerUuid: string,
        keep: string,
        items: OverlapItem[],
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_overlap_approval a SET status = 'superseded', "updatedAt" = now()
              WHERE a."partnerUuid" = $1 AND a.status = 'approved' AND a.uuid <> $2
                AND EXISTS (SELECT 1 FROM jsonb_array_elements(a.items) i WHERE i->>'uuid' = ANY($3::text[]))`,
            [partnerUuid, keep, items.map(i => i.uuid)],
        );
    }

    async ofPartner(
        ctx: RequestContext,
        partnerUuid: string,
    ): Promise<Array<Record<string, unknown>>> {
        return ctxQueryBounded<Record<string, unknown>>(
            this.connection,
            ctx,
            `SELECT uuid, number, status, mode, "capPercent"::float8 AS "capPercent", priority, items, currency,
                    "totalPayout"::float8 AS "totalPayout", "createdAt"
               FROM rebate_overlap_approval WHERE "partnerUuid" = $1 ORDER BY id DESC`,
            [partnerUuid],
            LIST_CEILING,
        );
    }
}
