import { UserInputError } from '@vendure/core';

import { assertIsoDay } from '../date-rules';
import type { ProductRuleInput, ProductRuleRow } from './product-rule-types';

export interface StoredRule extends ProductRuleRow {
    id: number;
}

export interface RuleChange {
    // Stored rules to close and the day they end; a rule that never started ends on its own start day (void).
    closed: Array<{ id: number; validTo: string }>;
    // The rules of the territory after the change, as the range is computed from them.
    rows: ProductRuleRow[];
}

export function planRuleChange(
    stored: readonly StoredRule[],
    inputs: readonly ProductRuleInput[],
    day: string,
): RuleChange {
    const closed: RuleChange['closed'] = [];
    const rows: ProductRuleRow[] = [];
    for (const rule of stored) {
        if (rule.validTo !== null && rule.validTo <= day) {
            rows.push(rule);
            continue;
        }
        const validTo = rule.validFrom > day ? rule.validFrom : day;
        closed.push({ id: rule.id, validTo });
        rows.push({ ...rule, validTo });
    }
    for (const input of inputs) {
        const validTo = input.validTo ? assertIsoDay(input.validTo, 'validTo') : null;
        if (validTo !== null && validTo <= day) {
            throw new UserInputError('A rule must end after the day the change starts');
        }
        rows.push({ exclude: input.exclude, validFrom: day, validTo, filter: input.filter });
    }
    return { closed, rows };
}
