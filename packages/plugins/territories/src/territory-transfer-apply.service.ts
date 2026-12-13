import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { Territory } from './entities/territory.entity';
import { PartnerTerritoryMember } from './entities/partner-territory-member.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { EffectiveDateService } from './effective-date.service';
import { ProductTransferApplyService } from './product/product-transfer-apply.service';
import { MEMBER_BATCH_LIMIT } from './member-limits';
import { withPartnerAndChannelLocks } from './partner-territory/partner-write-lock';
import { planMove } from './transfer-rules';
import { counterpartiesBehind, sameCounterparties } from './transfer-counterparties';
import {
    TRANSFER_COUNTERPARTIES_CHANGED,
    TRANSFER_LEGACY_KEY,
    type TransferOutcome,
} from './transfer-types';
import { PartnerTerritoryMemberService } from './partner-territory/partner-territory-member.service';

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
        private readonly members: PartnerTerritoryMemberService,
    ) {}

    today(): string {
        return this.dates.today();
    }

    // Takes the locks of the request's partners, then of the channel it moves them in, and runs the work in that transaction.
    async withTransferLock<T>(
        ctx: RequestContext,
        transferId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        const row = await this.connection
            .getRepository(ctx, TerritoryTransferRequest)
            .findOneOrFail({
                where: { id: transferId },
                select: { id: true, channelId: true, partners: true },
            });
        return withPartnerAndChannelLocks(
            this.connection,
            ctx,
            row.partners.map(p => p.partnerId),
            row.channelId,
            work,
        );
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
        if (row.partners.length === 0) return [TRANSFER_LEGACY_KEY];
        const ids = row.partners.map(p => p.partnerId);
        const day = this.today();
        const target = await this.connection
            .getRepository(txCtx, Territory)
            .findOneBy({ id: row.toTerritoryId });
        if (!target || target.status !== 'active') return ['The target territory is not active'];
        if (target.type !== 'primary') return ['Only primary territories support transfers'];
        const members = this.connection.getRepository(txCtx, PartnerTerritoryMember);
        const records = await findBounded(
            members,
            { where: { partnerId: In(ids), channelId: row.channelId, kind: 'primary' } },
            MEMBER_BATCH_LIMIT * 20,
        );
        const inactive = await ctxQueryBounded<{ id: number }>(
            this.connection,
            txCtx,
            `SELECT id FROM partner WHERE id = ANY($1::int[]) AND (status <> 'active' OR "retiredIntoPartnerId" IS NOT NULL)`,
            [ids],
            MEMBER_BATCH_LIMIT,
        );
        const plan = planMove(
            records.map(r => ({ ...r, id: Number(r.id) })),
            ids,
            row.fromTerritoryId,
            day,
        );
        const problems = [
            ...inactive.map(p => `Partner ${p.id} is inactive and can only be closed`),
            ...plan.problems,
        ];
        if (problems.length > 0) return problems;
        const behind = await counterpartiesBehind(this.connection, txCtx, ids, day);
        if (!sameCounterparties(behind, row.counterparties))
            return [TRANSFER_COUNTERPARTIES_CHANGED];
        // The request keeps the day the move really starts on.
        row.effectiveDate = day;
        const closing = records.filter(record => plan.closeIds.includes(Number(record.id)));
        for (const record of closing) record.validTo = day;
        await members.save(closing);
        await members.remove(records.filter(record => plan.removeIds.includes(Number(record.id))));
        await this.members.insertLocked(
            txCtx,
            ids.map(partnerId => ({
                partnerId,
                territoryId: row.toTerritoryId,
                channelId: row.channelId,
                kind: 'primary' as const,
                validFrom: day,
            })),
            day,
        );
        return [];
    }
}
