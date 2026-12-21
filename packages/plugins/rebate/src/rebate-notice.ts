export const NOTICE_WORKING_DAYS = 10;

// The first day new terms may start: that many Monday-to-Friday days after the given one (no holiday calendar).
export function earliestStart(today: string): string {
    const date = new Date(`${today}T00:00:00Z`);
    for (let left = NOTICE_WORKING_DAYS; left > 0; ) {
        date.setUTCDate(date.getUTCDate() + 1);
        if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) left -= 1;
    }
    return date.toISOString().slice(0, 10);
}
