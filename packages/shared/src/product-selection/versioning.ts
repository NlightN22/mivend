import { UserInputError } from '@vendure/core';

import { assertIsoDay } from '../iso-day';
import type { ProductRuleFilter, ProductRuleInput, ProductRuleRow } from './types';

export interface StoredRule extends ProductRuleRow {
    id: number;
}

export interface RuleChange {
    // Stored rules to close and the day they end; a rule that never started ends on its own start day (void).
    closed: Array<{ id: number; validTo: string }>;
    // Stored rules the change repeats: they stay as they are.
    kept: number[];
    // The inputs no stored rule already says: only these are inserted, from the day.
    added: ProductRuleInput[];
    // The rules of the territory after the change, as the range is computed from them.
    rows: ProductRuleRow[];
}

// Every list of a filter is a set and key order is lost in storage.
const canonical = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(canonical).sort().join(',')}]`;
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    return `{${Object.entries(value)
        .filter(([, v]) => v !== undefined && v !== null)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => `${k}:${canonical(v)}`)
        .join(',')}}`;
};

const meaning = (
    exclude: boolean,
    filter: ProductRuleFilter,
    validTo: string | null,
    pin: { productScopeUuid?: string | null; scopeVersion?: number | null },
): string =>
    `${exclude}|${validTo ?? ''}|${canonical(filter)}|${pin.productScopeUuid ?? ''}@${pin.scopeVersion ?? ''}`;

export function planRuleChange(
    stored: readonly StoredRule[],
    inputs: readonly ProductRuleInput[],
    day: string,
): RuleChange {
    const wanted = inputs.map(input => {
        const validTo = input.validTo ? assertIsoDay(input.validTo, 'validTo') : null;
        if (validTo !== null && validTo <= day) {
            throw new UserInputError('A rule must end after the day the change starts');
        }
        return {
            input,
            validTo,
            key: meaning(input.exclude, input.filter, validTo, input),
            kept: false,
        };
    });
    const closed: RuleChange['closed'] = [];
    const kept: number[] = [];
    const rows: ProductRuleRow[] = [];
    for (const rule of stored) {
        if (rule.validTo !== null && rule.validTo <= day) {
            rows.push(rule);
            continue;
        }
        // A rule that starts after the day cannot stand for one that applies from the day.
        const same =
            rule.validFrom <= day
                ? wanted.find(
                      w =>
                          !w.kept &&
                          w.key === meaning(rule.exclude, rule.filter, rule.validTo, rule),
                  )
                : undefined;
        if (same) {
            same.kept = true;
            kept.push(rule.id);
            rows.push(rule);
            continue;
        }
        const validTo = rule.validFrom > day ? rule.validFrom : day;
        closed.push({ id: rule.id, validTo });
        rows.push({ ...rule, validTo });
    }
    const added: ProductRuleInput[] = [];
    for (const { input, validTo, kept: stays } of wanted) {
        if (stays) continue;
        added.push(input);
        rows.push({
            exclude: input.exclude,
            validFrom: day,
            validTo,
            filter: input.filter,
            productScopeUuid: input.productScopeUuid ?? null,
            scopeVersion: input.scopeVersion ?? null,
        });
    }
    return { closed, kept, added, rows };
}
