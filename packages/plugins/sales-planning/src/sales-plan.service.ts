import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { todayIso } from '@mivend/plugin-territories';
import { findBounded, withAggregateLock } from 'shared';

import { plansAwaitingCancellation, reviseCancellationPending } from './cancellation-rules';
import { SalesPlan } from './entities/sales-plan.entity';
import { COMPANY_MODEL_KIND, assertLinesFitPlan, isCompanyPlan } from './company-plan-rules';
import { assertCompaniesActive, type CompanyLineInput } from './company-plan-lines';
import { CompanyDirectoryService } from './company-directory.service';
import { compositionOf, modelForNewPlan } from './planning-model/plan-model-choice';
import { assertDropConfirmed, compositionLocked } from './composition-errors';
import { assertPartnersOnce, assertMembersOnly } from './composition-rules';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanPart } from './entities/sales-plan-part.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { validateLineTree, type LineDraft } from './line-tree';
import { planModelKindCode } from './plan-model-kind';
import { newPlanTopLines } from './new-plan-lines';
import { copyAllocations } from './allocation-copy';
import { copyAssignments } from './assignment/assignment-copy';
import { rewriteLines } from './allocation-rewrite';
import { insertLevels, loadDrafts } from './line-writer';
import { reviveOrThrow } from './plan-closed-state';
import { insertDraftVersion } from './plan-version-insert';
import { assertKnownKpis } from './plan-kpi-lines';
import { SalesPlanKpiFreezeService } from './sales-plan-kpi-freeze.service';
import { SalesPlanTerritoryService } from './sales-plan-territory.service';
import { claimTerritoryPeriod } from './territory-plan-period';
import { OPEN_VERSION_STATUSES, type PlanBasis, type PlanSnapshot } from './types';

const laterOf = (a: string, b: string): string => (a > b ? a : b);

export interface CreatePlanInput {
    periodStart: string;
    periodEnd: string;
    departmentErpId: string | null;
    companyLines?: readonly CompanyLineInput[];
    distributionDrafts?: readonly LineDraft[];
    ownerAdministratorId: string;
    modelId?: number | null;
    parentPlanId?: number | null;
    basis: PlanBasis;
    // A plan of one territory: the department, manager line and customer lines come from its composition on the period start.
    territoryId?: number | null;
    // The KPIs the plan is measured by; their definitions and slice members are frozen into the first version.
    kpiCodes: string[];
    createdByAdministratorId: string;
}

export type { CompanyLineInput };
export const planLockKey = (planId: number): string => `sales-plan:${planId}`;

@Injectable()
export class SalesPlanService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly kpis: SalesPlanKpiFreezeService,
        private readonly territories: SalesPlanTerritoryService,
        private readonly companies: CompanyDirectoryService,
    ) {}

    async createPlan(
        ctx: RequestContext,
        input: CreatePlanInput,
    ): Promise<{ plan: SalesPlan; version: SalesPlanVersion }> {
        if (input.periodStart > input.periodEnd)
            throw new Error('The period ends before it starts');
        return this.connection.withTransaction(ctx, async txCtx => {
            const frozen = await this.kpis.freeze(
                txCtx,
                input.kpiCodes,
                input.periodStart,
                input.periodEnd,
            );
            const model = await modelForNewPlan(this.connection, txCtx, input.modelId);
            const territoryId = input.territoryId ?? null;
            const topLines = await newPlanTopLines(this.companies, txCtx, {
                kindCode: model?.kindCode,
                territoryId,
                parentPlanId: input.parentPlanId ?? null,
                period: { from: input.periodStart, to: input.periodEnd },
                frozen,
                companyLines: input.companyLines ?? [],
                distributionLines: input.distributionDrafts,
            });
            if (territoryId !== null) {
                const period = { from: input.periodStart, to: input.periodEnd };
                await claimTerritoryPeriod(this.connection, txCtx, { territoryId, ...period });
            }
            const composed =
                territoryId === null
                    ? null
                    : await this.territories.compose(
                          txCtx,
                          territoryId,
                          laterOf(todayIso(), input.periodStart),
                          frozen.kpis,
                          frozen.sets,
                          input.periodStart,
                      );
            const number = await this.numbering.next(txCtx, 'sales-plan');
            const plan = await this.connection.getRepository(txCtx, SalesPlan).save(
                new SalesPlan({
                    number,
                    modelId: model?.id ?? null,
                    periodStart: input.periodStart,
                    periodEnd: input.periodEnd,
                    departmentErpId:
                        model?.kindCode === COMPANY_MODEL_KIND
                            ? null
                            : (composed?.composition.departmentErpId ?? input.departmentErpId),
                    territoryId,
                    ownerAdministratorId: input.ownerAdministratorId,
                    parentPlanId: input.parentPlanId ?? null,
                    effectiveVersionId: null,
                }),
            );
            const version = await insertDraftVersion(this.connection, txCtx, {
                planId: plan.id as number,
                versionNumber: 1,
                basis: input.basis,
                justification: null,
                previousVersionId: null,
                createdByAdministratorId: input.createdByAdministratorId,
                snapshot: {
                    method: 'manual',
                    filters: {},
                    baseline: null,
                    ...frozen,
                    ...composed?.snapshot,
                    composition: compositionOf(model, frozen.kpis),
                },
            });
            if (topLines.length > 0) {
                await insertLevels(
                    this.connection.getRepository(txCtx, SalesPlanLine),
                    version.id as number,
                    topLines,
                );
            }
            if (composed) {
                const lines = this.territories.linesFor(frozen.kpis, composed);
                await this.territories.freezeRanges(
                    txCtx,
                    plan,
                    version.id as number,
                    version.snapshot as PlanSnapshot,
                    lines,
                );
                await insertLevels(
                    this.connection.getRepository(txCtx, SalesPlanLine),
                    version.id as number,
                    lines,
                );
            }
            return { plan, version };
        });
    }

    // Replaces every line of a draft: the tree is validated first, then written parents first.
    async saveLines(
        ctx: RequestContext,
        versionId: number,
        lines: readonly LineDraft[],
    ): Promise<void> {
        const planId = await this.planIdOf(ctx, versionId);
        await withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const version = await this.connection
                .getRepository(txCtx, SalesPlanVersion)
                .findOneByOrFail({ id: versionId });
            if (version.status !== 'draft') throw new Error('Only a draft version can be edited');
            assertLinesFitPlan(
                isCompanyPlan(await planModelKindCode(this.connection, txCtx, planId)),
                lines,
            );
            validateLineTree(lines);
            assertKnownKpis(version.snapshot, lines);
            await assertCompaniesActive(this.companies, txCtx, lines);
            assertMembersOnly(
                version.snapshot,
                await loadDrafts(this.connection, txCtx, versionId),
                lines,
            );
            assertPartnersOnce(version.snapshot, [], lines);
            await rewriteLines(this.connection, txCtx, versionId, lines);
        });
    }

    // A new draft from the latest version, whatever closed it; only a revision of an approved plan needs a justification.
    async revise(
        ctx: RequestContext,
        planId: number,
        justification: string | null,
        createdByAdministratorId: string,
    ): Promise<SalesPlanVersion> {
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const [source] = await findBounded(versions, {
                where: { planId },
                order: { versionNumber: 'DESC' },
            });
            if (!source) throw new Error('The plan has no version to revise');
            if (OPEN_VERSION_STATUSES.includes(source.status)) {
                throw new Error('The plan already has an open version');
            }
            if (source.status === 'approved' && !justification?.trim()) {
                throw new Error('Revising an approved plan needs a justification');
            }
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: planId });
            const awaiting = await plansAwaitingCancellation(this.connection, txCtx, [plan]);
            if (awaiting.size > 0) throw reviseCancellationPending();
            // Reviving a closed plan makes it live again; a live one stays revisable even beside an older overlap.
            const closed = source.status !== 'returned' && plan.effectiveVersionId === null;
            if (plan.territoryId !== null && closed) {
                await claimTerritoryPeriod(this.connection, txCtx, {
                    territoryId: plan.territoryId,
                    from: plan.periodStart,
                    to: plan.periodEnd,
                    ownPlanId: planId,
                });
            }
            const drafts = await loadDrafts(this.connection, txCtx, source.id as number);
            const territorySource = plan.territoryId !== null ? source.snapshot : null;
            const revised = territorySource
                ? await this.territories.retake(txCtx, plan, territorySource, drafts)
                : { snapshot: source.snapshot, lines: drafts };
            const next = await reviveOrThrow(() =>
                insertDraftVersion(this.connection, txCtx, {
                    planId,
                    versionNumber: source.versionNumber + 1,
                    basis: source.basis,
                    justification: justification?.trim() ? justification : source.justification,
                    previousVersionId: source.id as number,
                    createdByAdministratorId,
                    snapshot: revised.snapshot,
                }),
            );
            if (territorySource && revised.snapshot) {
                await this.territories.freezeRanges(
                    txCtx,
                    plan,
                    next.id as number,
                    revised.snapshot,
                    revised.lines,
                );
            }
            const idByKey = await insertLevels(
                this.connection.getRepository(txCtx, SalesPlanLine),
                next.id as number,
                revised.lines,
            );
            await copyAllocations(
                this.connection,
                txCtx,
                source.id as number,
                next.id as number,
                idByKey,
            );
            if (plan.departmentErpId === null && plan.territoryId === null) {
                await copyAssignments(
                    this.connection,
                    txCtx,
                    source.id as number,
                    next.id as number,
                );
            }
            return next;
        });
    }

    // Retakes the composition of a draft without parts; lines with amounts leave only against the confirmation of exactly them.
    async refreshComposition(
        ctx: RequestContext,
        versionId: number,
        confirmDrop: string | null = null,
    ): Promise<void> {
        const planId = await this.planIdOf(ctx, versionId);
        await withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const version = await versions.findOneByOrFail({ id: versionId });
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: planId });
            if (version.status !== 'draft') {
                throw new UserInputError('Only a draft version can be refreshed');
            }
            if (plan.territoryId === null || !version.snapshot) {
                throw new UserInputError('Only a territory plan has a composition');
            }
            const parts = this.connection.getRepository(txCtx, SalesPlanPart);
            if (await parts.existsBy({ versionId })) throw compositionLocked();
            const drafts = await loadDrafts(this.connection, txCtx, versionId);
            const next = await this.territories.retake(txCtx, plan, version.snapshot, drafts);
            assertDropConfirmed(next.dropped, confirmDrop);
            version.snapshot = next.snapshot;
            await versions.save(version);
            await this.territories.dropRanges(txCtx, versionId);
            await this.territories.freezeRanges(txCtx, plan, versionId, next.snapshot, next.lines);
            await rewriteLines(this.connection, txCtx, versionId, next.lines);
        });
    }

    private async planIdOf(ctx: RequestContext, versionId: number): Promise<number> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        return version.planId;
    }
}
