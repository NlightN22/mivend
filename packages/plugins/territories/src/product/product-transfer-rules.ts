import { UserInputError } from '@vendure/core';
import { normalizeFilter, normalizeRules } from 'shared';
import type { ProductRuleFilter, ProductRuleRow, StoredRule } from 'shared';

import { covers, type ProductPeriods } from './product-transfer-periods';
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
        if (rule.fromScope || !open || rule.exclude !== closes || !moved.has(keyOf(rule.filter)))
            return rule;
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

// Product periods from the transfer day on.
export interface RangeSets {
    moved: ReadonlySet<number>;
    sourceStored: ProductPeriods;
    sourceAfter: ProductPeriods;
    // The stored target periods united with the periods that move.
    targetExpected: ProductPeriods;
    targetAfter: ProductPeriods;
}

const count = (ids: Iterable<number>, test: (id: number) => boolean): number => {
    let n = 0;
    for (const id of new Set(ids)) if (test(id)) n += 1;
    return n;
};

// A transfer is exact day by day: the source loses the moved periods and nothing else, the target gains them and nothing else.
export function rangeBlockers(sets: RangeSets): TransferBlocker[] {
    const { moved, sourceStored, sourceAfter, targetExpected, targetAfter } = sets;
    if (moved.size === 0) return [{ code: 'nothing_to_move', count: 0 }];
    const sourceDrift = count(
        [...sourceStored.keys(), ...sourceAfter.keys()],
        id => sourceAfter.get(id) !== (moved.has(id) ? undefined : sourceStored.get(id)),
    );
    const excluded = count(moved, id => !covers(targetAfter.get(id), targetExpected.get(id)));
    const extra = count(
        [...targetExpected.keys(), ...targetAfter.keys()],
        id =>
            !covers(targetExpected.get(id), targetAfter.get(id)) ||
            (!moved.has(id) && !covers(targetAfter.get(id), targetExpected.get(id))),
    );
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
