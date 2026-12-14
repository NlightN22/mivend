export const MAX_GOAL_LENGTH = 300;

// The form takes major units with up to two decimals; the server stores minor units. Empty means no budget.
export function parseBudgetMinor(raw: string): number | null | 'invalid' {
    const text = raw.trim().replace(',', '.');
    if (!text) return null;
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(text)) return 'invalid';
    return Math.round(Number(text) * 100);
}
