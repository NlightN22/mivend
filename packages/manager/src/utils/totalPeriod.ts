export const PERIOD_KINDS = ['month', 'quarter', 'year'] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

const isoDay = (year: number, monthIndex: number, day: number): string =>
    new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);

const VALUE: Record<PeriodKind, RegExp> = {
    month: /^(\d{4})-(0[1-9]|1[0-2])$/,
    quarter: /^(\d{4})-Q([1-4])$/,
    year: /^(\d{4})$/,
};

export const isPeriodValue = (kind: PeriodKind, value: string): boolean => VALUE[kind].test(value);

export function periodValueOf(kind: PeriodKind, today: Date): string {
    const year = today.getFullYear();
    const month = today.getMonth();
    if (kind === 'year') return String(year);
    if (kind === 'quarter') return `${year}-Q${Math.floor(month / 3) + 1}`;
    return `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function periodRange(kind: PeriodKind, value: string): { from: string; to: string } {
    const [, y, part] = VALUE[kind].exec(value) ?? [];
    const year = Number(y);
    const months = kind === 'year' ? 12 : kind === 'quarter' ? 3 : 1;
    const first = kind === 'year' ? 0 : (Number(part) - 1) * (kind === 'quarter' ? 3 : 1);
    return { from: isoDay(year, first, 1), to: isoDay(year, first + months, 0) };
}

// The previous, the current and the next year, the newest first.
export function periodValues(kind: PeriodKind, today: Date): string[] {
    const years = [1, 0, -1].map(shift => today.getFullYear() + shift);
    if (kind === 'year') return years.map(String);
    const parts =
        kind === 'quarter'
            ? ['Q4', 'Q3', 'Q2', 'Q1']
            : Array.from({ length: 12 }, (_, i) => String(12 - i).padStart(2, '0'));
    return years.flatMap(year => parts.map(part => `${year}-${part}`));
}
