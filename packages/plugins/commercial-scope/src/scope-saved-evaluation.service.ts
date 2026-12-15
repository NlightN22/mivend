import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertWithinCeiling, ctxQueryBounded } from 'shared';

import { assertMayUseTree, assertSeesSubjects } from './scope-access';
import { ScopeError } from './scope-errors';
import {
    MAX_EVALUATED_SUBJECTS,
    ScopeEvaluationService,
    type SubjectEvaluation,
} from './scope-evaluation.service';
import { loadScopeByUuid } from './scope-store';
import { ScopeVisibility } from './scope-visibility';
import { flattenCriteria } from './scope-validate';
import { SliceCatalogService } from './slice-catalog.service';
import { SliceFreshnessService } from './slice-freshness.service';
import type { ScopeMode, SubjectType } from './types';

export interface SavedScopeEvaluation {
    scopeUuid: string;
    subjectType: SubjectType;
    scopeVersion: number;
    mode: ScopeMode;
    dataDate: Date;
    // The slice definition versions the answer was computed with, for reproducing it later.
    definitionVersions: Record<string, number>;
    subjects: SubjectEvaluation[];
    limited: boolean;
}

// The entry point for rules: one call evaluates a saved scope on a batch of subjects (an order's partner and lines).
@Injectable()
export class ScopeSavedEvaluationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly evaluation: ScopeEvaluationService,
        private readonly freshness: SliceFreshnessService,
        private readonly catalog: SliceCatalogService,
        private readonly visibility: ScopeVisibility,
    ) {}

    async evaluate(
        ctx: RequestContext,
        scopeUuid: string,
        subjectIds: readonly number[],
        // limitToCaller: a hidden subject answers like a missing one (API reads, not rule engines).
        options: { enforceAccess?: boolean; limitToCaller?: boolean } = {},
    ): Promise<SavedScopeEvaluation> {
        assertWithinCeiling([...subjectIds], MAX_EVALUATED_SUBJECTS);
        const scope = await loadScopeByUuid(this.connection, ctx, scopeUuid);
        if (!scope) throw new ScopeError('notFound');
        if (options.limitToCaller) assertSeesSubjects(ctx, scope.subjectType);
        const criteria = flattenCriteria(scope.tree);
        if (options.enforceAccess) assertMayUseTree(ctx, criteria);
        const fresh = await this.freshness.of(ctx, criteria);
        const narrowing = options.limitToCaller
            ? await this.visibility.of(ctx, scope.subjectType)
            : null;
        const subjects = await this.evaluation.evaluate(
            ctx,
            scope.subjectType,
            scope.tree,
            subjectIds,
            fresh,
            narrowing,
        );
        const versions = await this.catalog.versions(ctx, [
            ...new Set(criteria.map(c => c.sliceKey)),
        ]);
        return {
            scopeUuid: scope.uuid,
            subjectType: scope.subjectType,
            scopeVersion: scope.version,
            mode: scope.mode,
            dataDate: fresh.dataDate,
            definitionVersions: Object.fromEntries(versions),
            subjects:
                scope.mode === 'frozen'
                    ? await this.byMembership(ctx, scope.id, subjects)
                    : subjects,
            limited: !!narrowing,
        };
    }

    // A frozen scope answers from the stored membership; the criteria stay as information on the current data.
    private async byMembership(
        ctx: RequestContext,
        scopeId: number,
        subjects: SubjectEvaluation[],
    ): Promise<SubjectEvaluation[]> {
        const members = await ctxQueryBounded<{ subjectId: number }>(
            this.connection,
            ctx,
            `SELECT "subjectId" FROM scope_frozen_member WHERE "scopeId" = $1 AND "subjectId" = ANY($2)`,
            [scopeId, subjects.map(s => s.subjectId)],
            MAX_EVALUATED_SUBJECTS,
        );
        const inside = new Set(members.map(m => Number(m.subjectId)));
        return subjects.map(s => ({
            ...s,
            result: inside.has(s.subjectId) ? 'matched' : 'not_matched',
        }));
    }
}
