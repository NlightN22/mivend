import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { loadRebateBasis, type RebateBasis, type RebateRef } from '../rebate-basis';
import { RebateFactPort } from '../rebate-fact-source';
import { currentWindow, measureRebate } from '../rebate-measure';
import { accrualDelta } from '../rebate-scale';
import { scopeOwnerOf } from '../rebate-turnover-filter';
import { governingOverlap, type DocumentRef } from './rebate-overlap-coverage';
import { applyOverlapPolicy, documentKey, type OverlapTarget } from './rebate-overlap-policy';
import type { OverlapItem, OverlapTrace } from './rebate-overlap-types';

export interface OverlapShare {
    cumulative: number;
    trace: OverlapTrace | null;
}

const LIVE = ['active', 'suspended', 'ended'];

export const documentOf = (basis: { uuid: string; programUuid: string | null }): DocumentRef =>
    basis.programUuid
        ? { kind: 'program', uuid: basis.programUuid }
        : { kind: 'agreement', uuid: basis.uuid };

// Applies the approved compatibility policy to what one document pays; the caller holds the partner lock.
@Injectable()
export class RebateOverlapShareService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
    ) {}

    // Unknown when a competing document has no fact yet: nothing is booked or settled until it is known.
    async adjust(
        ctx: RequestContext,
        basis: RebateBasis,
        own: { cumulative: number; base: number },
        factTo: string,
    ): Promise<OverlapShare | 'unknown'> {
        const self = documentOf(basis);
        const governing = await governingOverlap(this.connection, ctx, basis.partnerUuid, self);
        if (!governing) return { cumulative: own.cumulative, trace: null };
        const ownItem = governing.items.find(i => i.kind === self.kind && i.uuid === self.uuid);
        const ownKey = documentKey(self.kind, self.uuid);
        const targets: OverlapTarget[] = [
            { key: ownKey, number: ownItem?.number ?? '', amount: own.cumulative, base: own.base },
        ];
        for (const item of governing.items) {
            if (item.kind === self.kind && item.uuid === self.uuid) continue;
            const target = await this.competitor(ctx, basis, item, factTo);
            if (target !== 'skip') targets.push(target);
        }
        const outcome = applyOverlapPolicy(governing.policy, targets);
        if (!outcome) return 'unknown';
        const share = outcome.entries.find(e => e.key === ownKey)?.share ?? own.cumulative;
        return {
            cumulative: share,
            trace: {
                approvalUuid: governing.uuid,
                approvalNumber: governing.number,
                mode: governing.policy.mode,
                capPercent: governing.policy.capPercent,
                capAmount: outcome.capAmount,
                entries: outcome.entries,
            },
        };
    }

    private async competitor(
        ctx: RequestContext,
        basis: RebateBasis,
        item: OverlapItem,
        factTo: string,
    ): Promise<OverlapTarget | 'skip'> {
        const ref = await this.refOf(ctx, basis.partnerUuid, item);
        const other = ref && (await loadRebateBasis(this.connection, ctx, ref));
        if (!other || !LIVE.includes(other.status) || other.periodFrom > factTo) return 'skip';
        const to = factTo < other.periodTo ? factTo : other.periodTo;
        const window = currentWindow(other, to, to);
        const owner = scopeOwnerOf(other);
        const fact = await measureRebate(this.facts, ctx, other, window.from, window.to, owner);
        const key = documentKey(item.kind, item.uuid);
        if (!fact) {
            if (
                other.programUuid &&
                (await this.facts.isOutsideScope(ctx, owner, other.partnerUuid))
            )
                return 'skip';
            return { key, number: item.number, amount: null, base: null };
        }
        const amount = accrualDelta(fact.scale, fact.amount, 0, other.limit).cumulative;
        return { key, number: item.number, amount, base: fact.amount };
    }

    private async refOf(
        ctx: RequestContext,
        partnerUuid: string,
        item: OverlapItem,
    ): Promise<RebateRef | null> {
        if (item.kind === 'agreement') return { kind: 'agreement', uuid: item.uuid };
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_program_participation WHERE "programUuid" = $1 AND "partnerUuid" = $2 AND status = 'joined' LIMIT 1`,
            [item.uuid, partnerUuid],
        );
        return row ? { kind: 'participation', uuid: row.uuid, programUuid: item.uuid } : null;
    }
}
