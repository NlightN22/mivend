import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertWithinCeiling, ctxQuery } from 'shared';

import { combineScope } from './scope-combine';
import { withStatementTimeout } from './scope-db';
import { reportOf } from './scope-report';
import { criterionColumns, SUBJECT_BASE } from './scope-sql';
import { flattenCriteria } from './scope-validate';
import { bindNarrowing, type Narrowing } from './scope-visibility';
import type { ScopeFreshness } from './slice-freshness.service';
import type {
    CriterionNode,
    CriterionReport,
    CriterionResult,
    GroupNode,
    SubjectType,
} from './types';

export interface SubjectEvaluation {
    subjectId: number;
    label: string;
    result: CriterionResult;
    criteria: CriterionReport[];
}

export const MAX_EVALUATED_SUBJECTS = 1000;

type Row = Record<string, unknown>;

// Evaluates a criterion tree on given subjects in one statement, one boolean pair per criterion.
@Injectable()
export class ScopeEvaluationService {
    constructor(private readonly connection: TransactionalConnection) {}

    async evaluate(
        ctx: RequestContext,
        subject: SubjectType,
        tree: GroupNode,
        subjectIds: readonly number[],
        freshness: ScopeFreshness,
        narrowing: Narrowing | null = null,
    ): Promise<SubjectEvaluation[]> {
        assertWithinCeiling([...subjectIds], MAX_EVALUATED_SUBJECTS);
        if (subjectIds.length === 0) return [];
        const criteria = flattenCriteria(tree);
        const base = SUBJECT_BASE[subject];
        const values: unknown[] = [subjectIds];
        const columns = criterionColumns(subject, criteria, values);
        const seen = narrowing ? ` AND (${bindNarrowing(narrowing, values)})` : '';
        const rows = await withStatementTimeout(this.connection, ctx, txCtx =>
            ctxQuery<Row[]>(
                this.connection,
                txCtx,
                `SELECT ${base.id} AS id, ${base.label} AS label, ${columns}
                   FROM ${base.from} WHERE ${base.id} = ANY($1) AND ${base.where}${seen} ORDER BY ${base.id}`,
                values,
            ),
        );
        return rows.map(row => this.fold(row, tree, criteria, freshness));
    }

    private fold(
        row: Row,
        tree: GroupNode,
        criteria: readonly CriterionNode[],
        freshness: ScopeFreshness,
    ): SubjectEvaluation {
        const reports = new Map<CriterionNode, CriterionReport>();
        criteria.forEach((criterion, i) => {
            reports.set(
                criterion,
                reportOf(criterion, row[`m${i}`] === true, row[`n${i}`] === true, freshness.stale),
            );
        });
        const result = combineScope(tree, c => (reports.get(c) as CriterionReport).result);
        return {
            subjectId: Number(row.id),
            label: String(row.label ?? ''),
            result,
            criteria: criteria.map(c => reports.get(c) as CriterionReport),
        };
    }
}
