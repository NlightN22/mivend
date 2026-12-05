import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { ctxQueryBounded, QueryTooLargeError } from '../bounded-read';
import {
    conditionIdCount,
    MAX_CONDITIONS_PER_LIST,
    MAX_SELECTION_IDS,
    mergeConditions,
    rulePeriods,
} from './analytics-conditions';
import type {
    CompiledSelection,
    SelectionCondition,
    SelectionPeriod,
} from './analytics-conditions';
import { ruleCondition } from './analytics-mapping';
import { filterConditionSql, SqlParams } from './sql';
import type { ProductRuleRow } from './types';

type Db = Pick<TransactionalConnection, 'getRepository'>;

interface CompiledRule {
    exclude: boolean;
    // Null: the rule matches no product, so it selects and removes nothing.
    own: () => Promise<SelectionCondition | null>;
    byIds: () => Promise<SelectionCondition | null>;
}

const once = <T>(read: () => Promise<T>): (() => Promise<T>) => {
    let value: Promise<T> | null = null;
    return () => (value ??= read());
};

function compiledRule(
    db: Db,
    ctx: RequestContext,
    rule: ProductRuleRow,
    includeDeleted: boolean,
): CompiledRule {
    const byIds = once(async (): Promise<SelectionCondition | null> => {
        const params = new SqlParams();
        const rows = await ctxQueryBounded<{ id: string }>(
            db,
            ctx,
            `SELECT p."customFieldsExternalid" AS id FROM product p
              WHERE ${filterConditionSql(rule.filter, params, includeDeleted)}
                AND p."customFieldsExternalid" IS NOT NULL AND p."customFieldsExternalid" <> ''`,
            params.values,
            MAX_SELECTION_IDS,
        );
        return rows.length === 0 ? null : { productIds: rows.map(row => row.id) };
    });
    return {
        exclude: rule.exclude,
        byIds,
        own: once(async () => (await ruleCondition(db, ctx, rule.filter)) ?? byIds()),
    };
}

const isUnionable = (c: SelectionCondition): boolean =>
    Object.keys(c).length === 1 && !c.propertyFilters;

// One side of a period; when the conditions do not fit a list, the compound ones fall back to ids, which merge into one.
async function side(rules: readonly CompiledRule[]): Promise<SelectionCondition[]> {
    const read = async (
        pick: (rule: CompiledRule) => Promise<SelectionCondition | null>,
    ): Promise<SelectionCondition[]> => {
        const out: SelectionCondition[] = [];
        for (const rule of rules) {
            const condition = await pick(rule);
            if (condition) out.push(condition);
        }
        return mergeConditions(out);
    };
    const own = await read(rule => rule.own());
    if (own.length <= MAX_CONDITIONS_PER_LIST) return own;
    return read(async rule => {
        const condition = await rule.own();
        return condition && !isUnionable(condition) ? rule.byIds() : condition;
    });
}

const fits = (period: SelectionPeriod): boolean =>
    period.include.length <= MAX_CONDITIONS_PER_LIST &&
    period.exclude.length <= MAX_CONDITIONS_PER_LIST &&
    [...period.include, ...period.exclude].reduce((t, c) => t + conditionIdCount(c), 0) <=
        MAX_SELECTION_IDS;

// Compiles the rules of [from, toExclusive) into analytics conditions, or product ids for what has no exact condition.
export async function compileSelection(
    db: Db,
    ctx: RequestContext,
    rules: readonly ProductRuleRow[],
    from: string,
    toExclusive: string,
    // True when ids must also cover soft-deleted products, as a range saved before the deletion does.
    { includeDeleted = false }: { includeDeleted?: boolean } = {},
): Promise<CompiledSelection> {
    const compiled = rules.map(rule => compiledRule(db, ctx, rule, includeDeleted));
    const periods: SelectionPeriod[] = [];
    try {
        for (const part of rulePeriods(rules, from, toExclusive)) {
            const active = part.rules.map(index => compiled[index]);
            const include = await side(active.filter(rule => !rule.exclude));
            if (include.length === 0) return { state: 'EMPTY' };
            const exclude = await side(active.filter(rule => rule.exclude));
            const period = { from: part.from, to: part.to, include, exclude };
            if (!fits(period)) return { state: 'TOO_LARGE' };
            periods.push(period);
        }
    } catch (error) {
        if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE' };
        throw error;
    }
    return periods.length === 0 ? { state: 'EMPTY' } : { state: 'OK', periods };
}
