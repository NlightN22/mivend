import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { CycleWindowFeedService } from './cycle-window-feed.service';
import { assertPartnersOnce, assertMembersOnly } from './composition-rules';
import { amountsOf, enforcePins } from './assignment/pinned-heads';
import { assertCountLines } from './count-kpi';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lineAccess, readsWholePlan } from './line-scope';
import { validateLineTree, type LineDraft } from './line-tree';
import { insertLevels } from './line-writer';
import {
    assertOpen,
    draftOf,
    isMinorUnits,
    parentKeyOf,
    subtreeOf,
    visibleLine,
    type LineChangeArgs,
    type LineUpsertArgs,
    type Locked,
} from './line-writer-helpers';
import type { SalesPlanVersionDto } from './sales-plan-api.types';
import { toVersionDto } from './sales-plan-mapping';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';
export type { LineChangeArgs, LineInputArgs, LineUpsertArgs } from './line-writer-helpers';
import { SalesPlanPartService } from './sales-plan-part.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';
import { planLockKey } from './sales-plan.service';
import { PLAN_LINE_CEILING } from './types';

// Line-level writes of a draft: every line is checked against what the caller answers for, under the plan lock.
@Injectable()
export class SalesPlanLineWriterService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
        private readonly partners: SalesPlanPartnerAccessService,
        private readonly parts: SalesPlanPartService,
        private readonly cycleFeed?: CycleWindowFeedService,
    ) {}

    // Amounts and targets of single lines: strictly below a line the caller owns, or any line for the plan owner.
    updateLines(
        ctx: RequestContext,
        versionId: number,
        changes: readonly LineChangeArgs[],
    ): Promise<SalesPlanVersionDto> {
        for (const change of changes) {
            for (const value of [change.targetAmount, change.amount]) {
                if (value != null && !isMinorUnits(value))
                    throw new UserInputError('Invalid amount');
            }
        }
        return this.inDraft(ctx, versionId, async ({ version, lines, access, locked, repo }) => {
            const byId = new Map(lines.map(line => [String(line.id), line]));
            const touched = changes.map(change => {
                const line = visibleLine(byId, access, change.lineId);
                if (!access.writable.has(line.id as number)) throw new ForbiddenError();
                assertOpen(locked, [line.id as number]);
                if (change.targetAmount != null) line.targetAmount = change.targetAmount;
                if (change.amount != null) line.amount = change.amount;
                return line;
            });
            validateLineTree(lines.map(draftOf));
            assertCountLines(version.snapshot, lines);
            await repo.save(touched, { chunk: 1000 });
        });
    }

    // Bottom-up: a proposal goes on a line the caller owns or on one below it; the target stays with the line above.
    propose(
        ctx: RequestContext,
        versionId: number,
        proposals: ReadonlyArray<{ lineId: string; proposalAmount: number }>,
    ): Promise<SalesPlanVersionDto> {
        for (const proposal of proposals) {
            if (!isMinorUnits(proposal.proposalAmount))
                throw new UserInputError('Invalid proposal');
        }
        return this.inDraft(ctx, versionId, async ({ version, lines, access, locked, repo }) => {
            const byId = new Map(lines.map(line => [String(line.id), line]));
            const touched = proposals.map(proposal => {
                const line = visibleLine(byId, access, proposal.lineId);
                if (!access.proposable.has(line.id as number)) throw new ForbiddenError();
                assertOpen(locked, [line.id as number]);
                line.proposalAmount = proposal.proposalAmount;
                return line;
            });
            assertCountLines(version.snapshot, lines);
            await repo.save(touched, { chunk: 1000 });
        });
    }

    // Touches only the lines it names: edits existing ones, adds new ones, removes ones with what is below them.
    changeUnder(
        ctx: RequestContext,
        versionId: number,
        targetLineId: number,
        upserts: readonly LineUpsertArgs[],
        removeLineIds: readonly string[],
    ): Promise<SalesPlanVersionDto> {
        for (const upsert of upserts) {
            for (const value of [upsert.targetAmount, upsert.amount, upsert.proposalAmount]) {
                if (value != null && !isMinorUnits(value))
                    throw new UserInputError('Invalid amount');
            }
        }
        return this.inDraft(
            ctx,
            versionId,
            async ({ version, lines, access, locked, repo, ctx: txCtx }) => {
                if (!lines.some(l => l.id === targetLineId) || !access.visible.has(targetLineId)) {
                    throw new EntityNotFoundError('SalesPlanLine', String(targetLineId));
                }
                if (!access.attachable.has(targetLineId)) throw new ForbiddenError();
                const byId = new Map(lines.map(line => [String(line.id), line]));
                const below = subtreeOf(lines, [targetLineId], false);
                const removed = removeLineIds.map(id => visibleLine(byId, access, id));
                for (const line of removed)
                    if (!below.has(line.id as number)) throw new ForbiddenError();
                const doomed = subtreeOf(
                    lines,
                    removed.map(line => line.id as number),
                    true,
                );
                assertOpen(locked, [targetLineId, ...doomed]);
                const fresh: LineDraft[] = [];
                const existingParents = new Map<string, number>();
                const edited: SalesPlanLine[] = [];
                const newKeys = new Set(upserts.filter(u => !u.lineId).map(u => `new:${u.key}`));
                for (const upsert of upserts) {
                    if (upsert.lineId) {
                        const line = visibleLine(byId, access, upsert.lineId);
                        const id = line.id as number;
                        if (!below.has(id) || doomed.has(id) || !access.writable.has(id)) {
                            throw new ForbiddenError();
                        }
                        assertOpen(locked, [id]);
                        if (line.kind !== upsert.kind || line.subjectId !== upsert.subjectId) {
                            throw new UserInputError(
                                'The kind and the subject of a line do not change',
                            );
                        }
                        if (upsert.targetAmount != null) line.targetAmount = upsert.targetAmount;
                        if (upsert.amount != null) line.amount = upsert.amount;
                        if (upsert.proposalAmount != null) {
                            if (!access.proposable.has(id)) throw new ForbiddenError();
                            line.proposalAmount = upsert.proposalAmount;
                        }
                        edited.push(line);
                        continue;
                    }
                    if (!upsert.key) throw new UserInputError('A new line needs a key');
                    if (upsert.targetAmount == null || upsert.amount == null) {
                        throw new UserInputError('A new line needs a target and an amount');
                    }
                    const parentKey = parentKeyOf(
                        upsert,
                        targetLineId,
                        byId,
                        access,
                        below,
                        doomed,
                        newKeys,
                        locked,
                    );
                    if (!newKeys.has(parentKey)) existingParents.set(parentKey, Number(parentKey));
                    fresh.push({
                        key: `new:${upsert.key}`,
                        parentKey,
                        kind: upsert.kind,
                        subjectId: upsert.subjectId,
                        metric: upsert.metric,
                        targetAmount: upsert.targetAmount,
                        proposalAmount: null,
                        amount: upsert.amount,
                    });
                }
                await this.cycleFeed?.feedNewLines(txCtx, version.planId, fresh);
                const kept = lines.filter(line => !doomed.has(line.id as number));
                validateLineTree([...kept.map(draftOf), ...fresh]);
                assertCountLines(version.snapshot, [...edited, ...fresh]);
                assertPartnersOnce(version.snapshot, kept, fresh);
                assertMembersOnly(version.snapshot, lines, fresh);
                await this.partners.assertVisible(
                    ctx,
                    fresh.filter(line => line.kind === 'partner').map(line => line.subjectId),
                );
                if (doomed.size > 0) await repo.delete([...doomed]);
                if (edited.length > 0) await repo.save(edited, { chunk: 1000 });
                await insertLevels(repo, versionId, fresh, null, existingParents);
            },
        );
    }

    async inDraft(
        ctx: RequestContext,
        versionId: number,
        work: (locked: Locked) => Promise<void>,
    ): Promise<SalesPlanVersionDto> {
        const scope = await this.scopes.resolve(ctx);
        const found = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!found || !(await this.read.isVisible(ctx, scope, found.planId))) {
            throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        }
        await withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const version = await this.connection
                .getRepository(txCtx, SalesPlanVersion)
                .findOneByOrFail({ id: versionId });
            if (version.status !== 'draft') {
                throw new UserInputError('Only a draft version can be edited');
            }
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: version.planId });
            const repo = this.connection.getRepository(txCtx, SalesPlanLine);
            const lines = await findBounded(repo, { where: { versionId } }, PLAN_LINE_CEILING);
            const access = lineAccess(
                lines.map(line => ({
                    id: line.id as number,
                    parentLineId: line.parentLineId,
                    kind: line.kind,
                    subjectId: line.subjectId,
                })),
                accessOf(scope, plan),
            );
            const locked = await this.parts.lockedLineIds(txCtx, versionId, lines);
            const before = amountsOf(lines);
            await work({ version, lines, access, locked, repo, ctx: txCtx });
            await enforcePins(this.connection, txCtx, plan, versionId, before, locked, repo);
        });
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: found.planId });
        const fresh = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        return toVersionDto(plan, fresh, readsWholePlan(accessOf(scope, plan)));
    }
}
