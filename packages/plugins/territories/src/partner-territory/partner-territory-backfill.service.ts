import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { PartnerScopeService, unlinkLockKey } from '@mivend/plugin-partners';
import { ctxQuery, ctxQueryBounded, findBounded, lockAggregates } from 'shared';
import { In } from 'typeorm';

import { EffectiveDateService } from '../effective-date.service';
import { PartnerTerritoryBackfillLog } from '../entities/partner-territory-backfill-log.entity';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { channelLockKey, MEMBER_BATCH_LIMIT } from '../member-limits';
import { TerritoryScopeService } from '../territory-scope.service';
import { PartnerTerritoryMemberService } from './partner-territory-member.service';
import { planBackfill, type ResolvedConflict } from './partner-territory-rules';
import {
    CANDIDATE_ROW_BUDGET,
    derivedMembers,
    nextPartnerIds,
    partnersWithoutLink,
} from './partner-territory-sql';

export const TERRITORY_BACKFILL_BATCH = 200;
export const TERRITORY_BACKFILL_MAX_BATCHES = 50;
export const TERRITORY_BACKFILL_LOCK_TIMEOUT_MS = 10_000;
const SAMPLE = 5;
const CHANNELS_CEILING = 1_000;

export interface PartnerTerritoryBackfillResult {
    dryRun: boolean;
    day: string;
    scanned: number;
    partnersToWrite: number;
    membersToWrite: number;
    alreadyPresent: number;
    resolvedConflictPartners: number;
    withoutOpenLink: number;
    batches: number;
    hasMore: boolean;
    resolvedConflicts: ResolvedConflict[];
}

interface BatchOutcome {
    resolved: ResolvedConflict[];
    written: number[];
    members: number;
    alreadyPresent: number;
}

// Bounded and restartable: a call handles at most 50 batches of 200 partners and reports hasMore; reruns skip what exists.
@Injectable()
export class PartnerTerritoryBackfillService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerScopes: PartnerScopeService,
        private readonly members: PartnerTerritoryMemberService,
        private readonly dates: EffectiveDateService,
    ) {}

    async run(
        ctx: RequestContext,
        dryRun: boolean,
        batchSize = TERRITORY_BACKFILL_BATCH,
        maxBatches = TERRITORY_BACKFILL_MAX_BATCHES,
        lockTimeoutMs = TERRITORY_BACKFILL_LOCK_TIMEOUT_MS,
        rowBudget = CANDIDATE_ROW_BUDGET,
    ): Promise<PartnerTerritoryBackfillResult> {
        const actor = await this.assertWholeCompany(ctx);
        const day = this.dates.today();
        const result: PartnerTerritoryBackfillResult = {
            dryRun,
            day,
            scanned: 0,
            partnersToWrite: 0,
            membersToWrite: 0,
            alreadyPresent: 0,
            resolvedConflictPartners: 0,
            withoutOpenLink: await partnersWithoutLink(this.connection, ctx, day),
            batches: 0,
            hasMore: false,
            resolvedConflicts: [],
        };
        let cursor = 0;
        while (result.batches < maxBatches) {
            const { ids, exhausted } = await nextPartnerIds(
                this.connection,
                ctx,
                day,
                cursor,
                batchSize,
                rowBudget,
            );
            if (ids.length === 0) return result;
            cursor = ids[ids.length - 1];
            result.batches += 1;
            result.scanned += ids.length;
            const outcome = dryRun
                ? await this.plan(ctx, ids, day)
                : await this.connection.withTransaction(ctx, tx =>
                      this.write(tx, ids, day, actor, lockTimeoutMs),
                  );
            result.partnersToWrite += outcome.written.length;
            result.membersToWrite += outcome.members;
            result.alreadyPresent += outcome.alreadyPresent;
            result.resolvedConflictPartners += new Set(outcome.resolved.map(r => r.partnerId)).size;
            result.resolvedConflicts.push(
                ...outcome.resolved.slice(0, SAMPLE - result.resolvedConflicts.length),
            );
            if (exhausted) return result;
        }
        result.hasMore = true;
        return result;
    }

    private async plan(ctx: RequestContext, ids: number[], day: string): Promise<BatchOutcome> {
        const rows = await derivedMembers(this.connection, ctx, day, ids);
        const existing = await this.existing(ctx, ids);
        const plan = planBackfill(rows, existing, day);
        return {
            resolved: plan.resolved,
            written: [...new Set(plan.toWrite.map(row => row.partnerId))],
            members: plan.toWrite.length,
            alreadyPresent: plan.alreadyPresent,
        };
    }

    // Locks first (partner links, then every channel), reads after: a link or member edit waits for the batch.
    private async write(
        tx: RequestContext,
        ids: number[],
        day: string,
        actor: string | null,
        lockTimeoutMs: number,
    ): Promise<BatchOutcome> {
        await ctxQuery(this.connection, tx, "select set_config('lock_timeout', $1, true)", [
            `${lockTimeoutMs}ms`,
        ]);
        const channels = await ctxQueryBounded<{ id: number }>(
            this.connection,
            tx,
            'SELECT id FROM sales_channel',
            [],
            CHANNELS_CEILING,
        );
        await lockAggregates(this.connection, tx, ids.map(unlinkLockKey));
        await lockAggregates(
            this.connection,
            tx,
            channels.map(channel => channelLockKey(Number(channel.id))),
        );
        const rows = await derivedMembers(this.connection, tx, day, ids);
        const plan = planBackfill(rows, await this.existing(tx, ids), day);
        const { saved } = await this.members.insertLocked(tx, plan.toWrite, day);
        const written = [...new Set(saved.map(row => row.partnerId))].sort((a, b) => a - b);
        if (written.length > 0) {
            await this.connection.getRepository(tx, PartnerTerritoryBackfillLog).save(
                new PartnerTerritoryBackfillLog({
                    runDay: day,
                    actorAdministratorId: actor,
                    partnerIds: written,
                    memberCount: saved.length,
                }),
            );
        }
        return {
            resolved: plan.resolved,
            written,
            members: saved.length,
            alreadyPresent: plan.alreadyPresent,
        };
    }

    private existing(ctx: RequestContext, ids: number[]): Promise<PartnerTerritoryMember[]> {
        return findBounded(
            this.connection.getRepository(ctx, PartnerTerritoryMember),
            { where: { partnerId: In(ids) } },
            MEMBER_BATCH_LIMIT * 100,
        );
    }

    private async assertWholeCompany(ctx: RequestContext): Promise<string | null> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind !== 'all' || !(await this.partnerScopes.resolve(ctx, true)).all) {
            throw new ForbiddenError();
        }
        return scope.administratorId;
    }
}
