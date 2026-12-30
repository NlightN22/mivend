export interface Attainment {
    percent: number;
    verdict: 'fulfilled' | 'notFulfilled' | null;
}

// The verdict is read from fact against plan once the period has ended; nothing is stored.
export function planAttainment(
    plan: number,
    fact: number | null,
    ended: boolean,
): Attainment | null {
    if (fact === null || !(plan > 0)) return null;
    const verdict = ended ? (fact >= plan ? 'fulfilled' : 'notFulfilled') : null;
    return { percent: Math.round((fact / plan) * 100), verdict };
}

// The end day is inclusive: the period is over from the next calendar day.
export function periodEnded(periodEnd: string, today: Date = new Date()): boolean {
    const pad = (n: number): string => String(n).padStart(2, '0');
    const now = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    return periodEnd.slice(0, 10) < now;
}
