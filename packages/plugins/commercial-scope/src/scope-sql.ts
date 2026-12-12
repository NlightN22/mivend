import { listFilterClause, type ListFilter } from 'shared';

import type { CompiledScope } from './scope-compile';
import { plainFilter } from './scope-compile';
import { scopeFilterConfig, sliceByKey } from './slices/slice-registry';
import { ALL_SLICE_KEY, type CriterionNode, type SubjectType } from './types';

interface SubjectBase {
    from: string;
    id: string;
    label: string;
    where: string;
}

export const SUBJECT_BASE: Record<SubjectType, SubjectBase> = {
    counterparty: { from: 'counterparty c', id: 'c.id', label: 'c."shortName"', where: 'true' },
    partner: { from: 'partner p', id: 'p.id', label: 'p."name"', where: 'true' },
    product: {
        from: 'product p',
        id: 'p.id',
        label: `(SELECT pt."name" FROM product_translation pt WHERE pt."baseId" = p.id ORDER BY pt.id LIMIT 1)`,
        where: 'p."deletedAt" IS NULL',
    },
    order: { from: '"order" o', id: 'o.id', label: 'o.code', where: 'true' },
};

export interface Bound {
    sql: string;
    values: unknown[];
}

const NAMED = /(?<!:):(scp_\w+)/g;

// The engine binds `:name`; the raw runner wants `$n`. Repeated names share one position.
export function bindNamed(sql: string, params: Record<string, unknown>, values: unknown[]): string {
    const position = new Map<string, number>();
    return sql.replace(NAMED, (_all, name: string) => {
        if (!(name in params)) throw new Error(`Unbound parameter ${name}`);
        let index = position.get(name);
        if (index === undefined) {
            values.push(params[name]);
            index = values.length;
            position.set(name, index);
        }
        return `$${index}`;
    });
}

function clause(
    subject: SubjectType,
    filter: ListFilter,
    prefix: string,
    values: unknown[],
): string {
    const built = listFilterClause(scopeFilterConfig(subject), filter, prefix);
    return built ? bindNamed(built.sql, built.params, values) : 'true';
}

// The compiled scope as one WHERE condition over the subject base; `values` may already hold earlier parameters.
export function scopeCondition(
    subject: SubjectType,
    compiled: CompiledScope,
    values: unknown[] = [],
): Bound {
    const included = clause(subject, compiled.include, 'scp_i_', values);
    const cut = compiled.exclude ? clause(subject, compiled.exclude, 'scp_e_', values) : null;
    const where = cut ? `(${included}) AND NOT coalesce((${cut}), false)` : `(${included})`;
    return { sql: `(${SUBJECT_BASE[subject].where}) AND ${where}`, values };
}

// One boolean column per criterion: does its condition hold, and is the slice value missing on the subject.
export function criterionColumns(
    subject: SubjectType,
    criteria: readonly CriterionNode[],
    values: unknown[],
): string {
    return criteria
        .map((criterion, i) => {
            if (criterion.sliceKey === ALL_SLICE_KEY) return `true AS m${i}, false AS n${i}`;
            const def = sliceByKey(criterion.sliceKey);
            if (!def) throw new Error(`Unknown slice ${criterion.sliceKey}`);
            const hit = clause(subject, plainFilter(criterion), `scp_c${i}_`, values);
            const missing = def.field.array
                ? `coalesce(cardinality(${def.field.sql}), 0) = 0`
                : `(${def.field.sql}) IS NULL`;
            return `coalesce((${hit}), false) AS m${i}, (${missing}) AS n${i}`;
        })
        .join(', ');
}
