import { UserInputError } from '@vendure/core';

import type { PlanLineKind } from './types';

export const COMPANY_MODEL_KIND = 'financial';

// A company line for the whole company: every organization together, no directory entry.
export const ALL_COMPANIES = 'all-companies';

// A company plan is a plan of the financial model; a distribution plan has no department either, so the model kind decides.
export const isCompanyPlan = (modelKindCode: string | null): boolean =>
    modelKindCode === COMPANY_MODEL_KIND;

// A company plan holds company lines only and a department plan never holds one.
export function assertLinesFitPlan(
    companyPlan: boolean,
    lines: ReadonlyArray<{ kind: PlanLineKind }>,
): void {
    const wrong = lines.some(line => (line.kind === 'company') !== companyPlan);
    if (wrong) {
        throw new UserInputError(
            companyPlan
                ? 'A company plan holds company lines only'
                : 'Company lines belong to a company plan',
        );
    }
}

const isoDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

// The financial model plans by month: one plan covers one whole calendar month.
export function assertSingleMonth(periodStart: string, periodEnd: string): void {
    const start = isoDay(periodStart);
    const lastDay = new Date(
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    ).toISOString();
    if (start.getUTCDate() !== 1 || periodEnd !== lastDay.slice(0, 10)) {
        throw new UserInputError('A financial plan covers exactly one calendar month');
    }
}
