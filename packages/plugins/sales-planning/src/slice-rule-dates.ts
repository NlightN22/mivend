import { UserInputError } from '@vendure/core';
import { assertIsoDay, type ProductRuleInput, type ProductRuleRow } from 'shared';

import { isMonthStart, monthBounds } from './kpi-rules';

export interface SliceRuleDates {
    // The earliest month start a change may take; null when the set never had a rule that applied.
    earliestStart: string | null;
    defaultStart: string;
}

const nextMonthStart = (month: string): string => {
    const end = Date.parse(`${monthBounds(month).to}T00:00:00Z`);
    return new Date(end + 86_400_000).toISOString().slice(0, 10);
};

// A first definition may start in any month; a later change starts after the current month, which keeps its rules.
export function sliceRuleDates(
    stored: readonly Pick<ProductRuleRow, 'validFrom' | 'validTo'>[],
    today: string,
): SliceRuleDates {
    const month = today.slice(0, 7);
    const defined = stored.some(rule => rule.validTo === null || rule.validTo > rule.validFrom);
    if (!defined) return { earliestStart: null, defaultStart: `${month}-01` };
    const next = nextMonthStart(month);
    return { earliestStart: next, defaultStart: next };
}

export function assertRuleDay(day: string, dates: SliceRuleDates): string {
    assertIsoDay(day, 'validFrom');
    if (!isMonthStart(day)) throw new UserInputError('Rules start on the first day of a month');
    if (dates.earliestStart !== null && day < dates.earliestStart) {
        throw new UserInputError(
            `The rules of the current and past months are kept: start from ${dates.earliestStart} or later`,
        );
    }
    return day;
}

// Whole months only, so a month has one set of rules.
export function assertRuleEnds(inputs: readonly ProductRuleInput[]): void {
    for (const input of inputs) {
        if (input.validTo && !isMonthStart(input.validTo)) {
            throw new UserInputError('A rule ends on the first day of a month');
        }
    }
}
