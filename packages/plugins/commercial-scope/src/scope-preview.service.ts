import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, ctxQuery } from 'shared';

import { callerMayUse } from './scope-access';
import { compileScope } from './scope-compile';
import { withStatementTimeout } from './scope-db';
import { ScopeError } from './scope-errors';
import { ScopeEvaluationService, type SubjectEvaluation } from './scope-evaluation.service';
import { bindNarrowing, ScopeVisibility } from './scope-visibility';
import { scopeCondition, SUBJECT_BASE } from './scope-sql';
import { validateTree } from './scope-validate';
import { SliceFreshnessService } from './slice-freshness.service';
import {
    PREVIEW_CAP,
    PREVIEW_SAMPLE,
    type CriterionResult,
    type ScopeMode,
    type GroupNode,
    type SubjectType,
} from './types';

export interface ScopePreview {
    subjectType: SubjectType;
    total: number;
    totalCapped: boolean;
    cap: number;
    dataDate: Date;
    staleSlices: string[];
    sample: SubjectEvaluation[];
    // Counts and lists cover only the records the caller may see.
    limited: boolean;
}

export interface ScopeCheck {
    subjectType: SubjectType;
    scopeVersion?: number;
    mode?: ScopeMode;
    dataDate: Date;
    result: CriterionResult;
    evaluation: SubjectEvaluation;
    limited: boolean;
}

// Draft trees: previews and per-criterion checks never write.
@Injectable()
export class ScopePreviewService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly freshness: SliceFreshnessService,
        private readonly evaluation: ScopeEvaluationService,
        private readonly visibility: ScopeVisibility,
    ) {}

    async preview(
        ctx: RequestContext,
        subject: SubjectType,
        tree: GroupNode,
        skip = 0,
    ): Promise<ScopePreview> {
        const criteria = validateTree(tree, subject, callerMayUse(ctx));
        const fresh = await this.freshness.of(ctx, criteria);
        const base = SUBJECT_BASE[subject];
        const condition = scopeCondition(subject, compileScope(tree, fresh.stale));
        const offset = Math.min(clampSkip(skip), PREVIEW_CAP);
        const narrowing = await this.visibility.of(ctx, subject);
        if (narrowing) {
            const seen = bindNarrowing(narrowing, condition.values);
            condition.sql = `(${condition.sql}) AND (${seen})`;
        }
        const { total, ids } = await withStatementTimeout(this.connection, ctx, async txCtx => {
            const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                this.connection,
                txCtx,
                `SELECT count(*)::int AS n FROM (SELECT 1 FROM ${base.from}
                   WHERE ${condition.sql} LIMIT ${PREVIEW_CAP + 1}) t`,
                condition.values,
            );
            const sample = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `SELECT ${base.id} AS id FROM ${base.from} WHERE ${condition.sql}
                   ORDER BY ${base.id} LIMIT ${PREVIEW_SAMPLE} OFFSET ${offset}`,
                condition.values,
            );
            return { total: n, ids: sample.map(row => Number(row.id)) };
        });
        return {
            subjectType: subject,
            total: Math.min(total, PREVIEW_CAP),
            totalCapped: total > PREVIEW_CAP,
            cap: PREVIEW_CAP,
            dataDate: fresh.dataDate,
            staleSlices: [...fresh.stale],
            sample: await this.evaluation.evaluate(ctx, subject, tree, ids, fresh),
            limited: !!narrowing,
        };
    }

    async check(
        ctx: RequestContext,
        subject: SubjectType,
        tree: GroupNode,
        subjectId: number,
    ): Promise<ScopeCheck> {
        const criteria = validateTree(tree, subject, callerMayUse(ctx));
        const fresh = await this.freshness.of(ctx, criteria);
        const narrowing = await this.visibility.of(ctx, subject);
        const [evaluation] = await this.evaluation.evaluate(
            ctx,
            subject,
            tree,
            [subjectId],
            fresh,
            narrowing,
        );
        if (!evaluation) throw new ScopeError('subjectNotFound');
        return {
            subjectType: subject,
            dataDate: fresh.dataDate,
            result: evaluation.result,
            evaluation,
            limited: !!narrowing,
        };
    }
}
