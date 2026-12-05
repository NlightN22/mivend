import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { findBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { Territory } from './entities/territory.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { EffectiveDateService } from './effective-date.service';
import { ProductTransferApplyService } from './product/product-transfer-apply.service';
import { rolledForward } from './effective-date.rules';
import { channelLockKey, MEMBER_BATCH_LIMIT } from './territory-member.service';
import { planMove } from './transfer-rules';
import type { TransferOutcome } from './transfer-types';

export interface TransferDecision {
    transferId: number;
    version: number;
    outcome: TransferOutcome;
    comment: string | null;
    approvalId?: string | null;
}

export type TransferDecisionResult = { applied: true } | { applied: false; reason: string };

// Moves the members or the product range and settles the request status; every method runs under the channel lock of the request.
@Injectable()
export class TerritoryTransferApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly dates: EffectiveDateService,
        private readonly products: ProductTransferApplyService,
    ) {}

    // The boundary of now, or the later date the request already names.
    async moveDay(ctx: RequestContext, row: TerritoryTransferRequest): Promise<string> {
        const boundary = await this.dates.boundary(ctx, [row.fromTerritoryId, row.toTerritoryId]);
        return rolledForward(row.effectiveDate ?? boundary, boundary);
    }

    // Takes the lock of the channel the request moves counterparties in, then runs the work in its transaction.
    async withTransferLock<T>(
        ctx: RequestContext,
        transferId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        const row = await this.connection
            .getRepository(ctx, TerritoryTransferRequest)
            .findOneOrFail({ where: { id: transferId }, select: { id: true, channelId: true } });
        return withAggregateLock(this.connection, ctx, channelLockKey(row.channelId), work);
    }

    async lockRow(txCtx: RequestContext, transferId: number): Promise<TerritoryTransferRequest> {
        return this.connection
            .getRepository(txCtx, TerritoryTransferRequest)
            .findOneOrFail({ where: { id: transferId }, lock: { mode: 'pessimistic_write' } });
    }

    async applyDecision(
        ctx: RequestContext,
        input: TransferDecision,
    ): Promise<TransferDecisionResult> {
        return this.withTransferLock(ctx, input.transferId, async txCtx => {
            const row = await this.lockRow(txCtx, input.transferId);
            if (row.status !== 'submitted') {
                return { applied: false, reason: `The request is already ${row.status}` };
            }
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            row.decidedAt = new Date();
            row.approvalId = input.approvalId ?? row.approvalId;
            row.statusReason = input.comment?.slice(0, 1000) ?? null;
            if (input.outcome === 'approved') {
                const problems =
                    row.kind === 'product'
                        ? await this.products.move(txCtx, row)
                        : await this.move(txCtx, row);
                row.status = problems.length > 0 ? 'failed' : 'approved';
                if (problems.length > 0) row.statusReason = problems.join('; ').slice(0, 1000);
            } else {
                row.status = input.outcome;
            }
            await this.connection.getRepository(txCtx, TerritoryTransferRequest).save(row);
            return { applied: true };
        });
    }

    // Returns what stops the move; nothing is written when there is a problem.
    private async move(txCtx: RequestContext, row: TerritoryTransferRequest): Promise<string[]> {
        const ids = row.counterparties.map(c => c.counterpartyId);
        const day = await this.moveDay(txCtx, row);
        const target = await this.connection
            .getRepository(txCtx, Territory)
            .findOneBy({ id: row.toTerritoryId });
        if (!target || target.status !== 'active') return ['The target territory is not active'];
        if (target.type !== 'primary') return ['Only primary territories support transfers'];
        const members = this.connection.getRepository(txCtx, TerritoryMember);
        const records = await findBounded(
            members,
            { where: { counterpartyId: In(ids), channelId: row.channelId, kind: 'primary' } },
            MEMBER_BATCH_LIMIT * 20,
        );
        const inactive = await findBounded(
            this.connection.getRepository(txCtx, Counterparty),
            { where: { id: In(ids), isActive: false }, select: { id: true } },
            MEMBER_BATCH_LIMIT,
        );
        const plan = planMove(
            records.map(r => ({ ...r, id: Number(r.id) })),
            ids,
            row.fromTerritoryId,
            day,
        );
        const problems = [
            ...inactive.map(c => `Counterparty ${c.id} is inactive and can only be closed`),
            ...plan.problems,
        ];
        if (problems.length > 0) return problems;
        // The request keeps the day the move really starts on.
        row.effectiveDate = day;
        const closing = records.filter(record => plan.closeIds.includes(Number(record.id)));
        for (const record of closing) record.validTo = day;
        await members.save(closing);
        await members.save(
            ids.map(
                counterpartyId =>
                    new TerritoryMember({
                        territoryId: row.toTerritoryId,
                        counterpartyId,
                        channelId: row.channelId,
                        kind: 'primary',
                        validFrom: day,
                        validTo: null,
                    }),
            ),
        );
        return [];
    }
}
