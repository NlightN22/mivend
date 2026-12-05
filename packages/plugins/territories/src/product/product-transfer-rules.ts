import { UserInputError } from '@vendure/core';
import { normalizeFilter, normalizeRules } from 'shared';
import type { ProductRuleFilter, ProductRuleRow, StoredRule } from 'shared';

import type { TransferBlocker } from './product-transfer-types';

export interface RulePlan {
    closed: Array<{ id: number; validTo: string }>;
    added: ProductRuleRow[];
    // The rules of the territory after the change, as its range is computed from them.
    rows: ProductRuleRow[];
}

export function normalizeSelection(filters: readonly ProductRuleFilter[]): ProductRuleFilter[] {
    if (filters.length === 0) throw new UserInputError('Choose the products to move');
    return normalizeRules(filters.map(filter => ({ exclude: false, filter }))).map(r => r.filter);
}

const keyOf = (filter: ProductRuleFilter): string => JSON.stringify(normalizeFilter(filter));

export const selectionRows = (
    selection: readonly ProductRuleFilter[],
    day: string,
): ProductRuleRow[] =>
    selection.map(filter => ({ exclude: false, validFrom: day, validTo: null, filter }));

// Closes the rules of one kind that repeat a selection filter (moving a range back) and, when asked, adds the opposite ones.
export function planTransferRules(
    stored: readonly StoredRule[],
    selection: readonly ProductRuleFilter[],
    day: string,
    side: 'source' | 'target',
    add: boolean,
): RulePlan {
    const moved = new Set(selection.map(keyOf));
    const closes = side === 'source' ? false : true;
    const closed: RulePlan['closed'] = [];
    const rows: ProductRuleRow[] = stored.map(rule => {
        const open = rule.validTo === null || rule.validTo > day;
        if (!open || rule.exclude !== closes || !moved.has(keyOf(rule.filter))) return rule;
        // A rule that has not started yet ends on its own start day.
        const validTo = rule.validFrom > day ? rule.validFrom : day;
        closed.push({ id: rule.id, validTo });
        return { ...rule, validTo };
    });
    const added = add
        ? selection.map(filter => ({
              exclude: side === 'source',
              validFrom: day,
              validTo: null,
              filter,
          }))
        : [];
    return { closed, added, rows: [...rows, ...added] };
}

export const openRuleCount = (rows: readonly ProductRuleRow[], day: string): number =>
    rows.filter(r => r.validTo === null || (r.validTo > day && r.validTo > r.validFrom)).length;

export interface RangeSets {
    moved: ReadonlySet<number>;
    sourceStored: ReadonlySet<number>;
    sourceAfter: ReadonlySet<number>;
    targetStored: ReadonlySet<number>;
    targetAfter: ReadonlySet<number>;
}

const count = (values: Iterable<number>, test: (id: number) => boolean): number => {
    let n = 0;
    for (const id of values) if (test(id)) n += 1;
    return n;
};

// A transfer is exact: the source loses the moved products and nothing else changes, the target gains them and nothing else.
export function rangeBlockers(sets: RangeSets): TransferBlocker[] {
    const { moved, sourceStored, sourceAfter, targetStored, targetAfter } = sets;
    if (moved.size === 0) return [{ code: 'nothing_to_move', count: 0 }];
    const sourceDrift =
        count(sourceAfter, id => !sourceStored.has(id) || moved.has(id)) +
        count(sourceStored, id => !moved.has(id) && !sourceAfter.has(id));
    const excluded = count(moved, id => !targetAfter.has(id));
    const extra =
        count(targetAfter, id => !targetStored.has(id) && !moved.has(id)) +
        count(targetStored, id => !moved.has(id) && !targetAfter.has(id));
    const found: TransferBlocker[] = [
        { code: 'source_drift', count: sourceDrift },
        { code: 'target_excluded', count: excluded },
        { code: 'target_extra', count: extra },
    ];
    return found.filter(blocker => blocker.count > 0);
}

export const sameProducts = (a: readonly number[], b: readonly number[]): boolean => {
    const known = new Set(a);
    return a.length === b.length && b.every(id => known.has(id));
};

export const describeBlockers = (blockers: readonly TransferBlocker[]): string =>
    `The range cannot be moved: ${blockers.map(b => `${b.code} (${b.count})`).join(', ')}`;
