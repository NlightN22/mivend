export const COMMITMENT_LEVELS = ['none', 'own', 'customer-signed'] as const;
export type CommitmentLevel = (typeof COMMITMENT_LEVELS)[number];

export const SPECIAL_TERMS_LIMIT_CODES = [
    'percent-cap.none',
    'percent-cap.own',
    'max-months',
] as const;
export type SpecialTermsLimitCode = (typeof SPECIAL_TERMS_LIMIT_CODES)[number];

// null: no cap (the customer-signed level has no size cap; the approval is always asked).
export interface SpecialTermsCaps {
    percentByLevel: Record<CommitmentLevel, number | null>;
    maxMonths: number | null;
}

export interface CapProblem {
    kind: 'percent' | 'duration';
    cap: number;
    value: number | null;
}

export interface CapSubject {
    commitmentLevel?: string | null;
    // The percent the approvers see; a markup (negative) and an unknown percent are not capped.
    percent?: number | null;
    validFrom?: string | Date | null;
    validTo?: string | Date | null;
}

// The last day a period starting on `from` may end, `months` calendar months on (the day clamps to the month's length).
export function latestEndOf(from: Date, months: number): Date {
    const end = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1));
    const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
    end.setUTCDate(Math.min(from.getUTCDate(), lastDay));
    return end;
}

const dayOf = (value: string | Date): Date | null => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};

// Pure and shared by the server and the form: what is filled is checked, what is missing is not asked here.
export function capProblems(subject: CapSubject, caps: SpecialTermsCaps): CapProblem[] {
    const problems: CapProblem[] = [];
    const level = COMMITMENT_LEVELS.find(l => l === subject.commitmentLevel);
    const percentCap = level ? caps.percentByLevel[level] : null;
    if (percentCap != null && subject.percent != null && subject.percent > percentCap) {
        problems.push({ kind: 'percent', cap: percentCap, value: subject.percent });
    }
    const from = subject.validFrom ? dayOf(subject.validFrom) : null;
    const to = subject.validTo ? dayOf(subject.validTo) : null;
    if (caps.maxMonths != null && from && to && to > latestEndOf(from, caps.maxMonths)) {
        problems.push({ kind: 'duration', cap: caps.maxMonths, value: null });
    }
    return problems;
}
