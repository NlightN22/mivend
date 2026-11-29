import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { findBounded, getManyBounded, withAggregateLock } from 'shared';
import type { Repository } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lineAccess, type LineAccess } from './line-scope';
import { validateLineTree, type LineDraft } from './line-tree';
import { insertLevels } from './line-writer';
import type { SalesPlanVersionDto } from './sales-plan-api.types';
import { toVersionDto } from './sales-plan-mapping';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';
import { planLockKey } from './sales-plan.service';
import { PLAN_LINE_CEILING } from './types';

export interface LineChangeArgs {
    lineId: string;
    targetAmount?: number | null;
    amount?: number | null;
}

export type LineInputArgs = Omit<LineDraft, 'parentKey' | 'proposalAmount'> & {
    parentKey?: string | null;
    proposalAmount?: number | null;
};

interface Locked {
    version: SalesPlanVersion;
    lines: SalesPlanLine[];
    access: LineAccess;
    repo: Repository<SalesPlanLine>;
}

const isMinorUnits = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;
const draftOf = (line: SalesPlanLine): LineDraft => ({
    key: String(line.id),
    parentKey: line.parentLineId === null ? null : String(line.parentLineId),
    kind: line.kind,
    subjectId: line.subjectId,
    metric: line.metric,
    targetAmount: line.targetAmount,
    proposalAmount: line.proposalAmount,
    amount: line.amount,
});

// Line-level writes of a draft: every line is checked against what the caller answers for, under the plan lock.
@Injectable()
export class SalesPlanLineWriterService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
        private readonly counterparties: CounterpartyService,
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
        return this.inDraft(ctx, versionId, async ({ lines, access, repo }) => {
            const byId = new Map(lines.map(line => [String(line.id), line]));
            const touched = changes.map(change => {
                const line = this.visibleLine(byId, access, change.lineId);
                if (!access.writable.has(line.id as number)) throw new ForbiddenError();
                if (change.targetAmount != null) line.targetAmount = change.targetAmount;
                if (change.amount != null) line.amount = change.amount;
                return line;
            });
            validateLineTree(lines.map(draftOf));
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
        return this.inDraft(ctx, versionId, async ({ lines, access, repo }) => {
            const byId = new Map(lines.map(line => [String(line.id), line]));
            const touched = proposals.map(proposal => {
                const line = this.visibleLine(byId, access, proposal.lineId);
                if (!access.proposable.has(line.id as number)) throw new ForbiddenError();
                line.proposalAmount = proposal.proposalAmount;
                return line;
            });
            await repo.save(touched, { chunk: 1000 });
        });
    }

    // Creates, edits and deletes everything below one line in a single step; the whole tree is validated again.
    replaceUnder(
        ctx: RequestContext,
        versionId: number,
        parentLineId: number,
        input: readonly LineInputArgs[],
    ): Promise<SalesPlanVersionDto> {
        return this.inDraft(ctx, versionId, async ({ lines, access, repo }) => {
            const parent = lines.find(line => line.id === parentLineId);
            if (!parent || !access.visible.has(parentLineId)) {
                throw new EntityNotFoundError('SalesPlanLine', String(parentLineId));
            }
            if (!access.proposable.has(parentLineId)) throw new ForbiddenError();
            const doomed = new Set<number>();
            const stack = [parentLineId];
            while (stack.length > 0) {
                const id = stack.pop() as number;
                for (const line of lines) {
                    if (line.parentLineId === id && !doomed.has(line.id as number)) {
                        doomed.add(line.id as number);
                        stack.push(line.id as number);
                    }
                }
            }
            const fresh: LineDraft[] = input.map(line => ({
                ...line,
                key: `new:${line.key}`,
                parentKey: line.parentKey ? `new:${line.parentKey}` : String(parentLineId),
                proposalAmount: line.proposalAmount ?? null,
            }));
            validateLineTree([
                ...lines.filter(line => !doomed.has(line.id as number)).map(draftOf),
                ...fresh,
            ]);
            await this.assertCustomersVisible(
                ctx,
                fresh.filter(line => line.kind === 'customer').map(line => line.subjectId),
            );
            if (doomed.size > 0) await repo.delete([...doomed]);
            await insertLevels(
                repo,
                versionId,
                fresh.map(line => ({
                    ...line,
                    parentKey: line.parentKey === String(parentLineId) ? null : line.parentKey,
                })),
                parentLineId,
            );
        });
    }

    // A customer line goes only on a customer the caller may see, so a manager plans for the own customers.
    private async assertCustomersVisible(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<void> {
        const wanted = [...new Set(erpIds)];
        if (wanted.length === 0) return;
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {})).andWhere(
            'c.erpId IN (:...wanted)',
            { wanted },
        );
        const found = await getManyBounded(qb, wanted.length);
        if (found.length !== wanted.length) throw new ForbiddenError();
    }

    private visibleLine(
        byId: ReadonlyMap<string, SalesPlanLine>,
        access: LineAccess,
        lineId: string,
    ): SalesPlanLine {
        const line = byId.get(lineId);
        if (!line || !access.visible.has(line.id as number)) {
            throw new EntityNotFoundError('SalesPlanLine', lineId);
        }
        return line;
    }

    private async inDraft(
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
            await work({ version, lines, access, repo });
        });
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: found.planId });
        const fresh = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        return toVersionDto(plan, fresh);
    }
}
