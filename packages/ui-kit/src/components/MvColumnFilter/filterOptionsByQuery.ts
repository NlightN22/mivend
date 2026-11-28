import type { ColumnFilterOption } from './columnFilterTypes';

export const SEARCHABLE_OPTION_COUNT = 8;

// The single hook for query matching: swap in the shared language-forgiving matcher here.
export function normalizeForMatch(text: string): string {
    return text.trim().toLowerCase().replace(/ё/g, 'е');
}

export function filterOptionsByQuery<T extends ColumnFilterOption>(
    options: T[],
    query: string,
): T[] {
    const needle = normalizeForMatch(query);
    return needle ? options.filter(o => normalizeForMatch(o.label).includes(needle)) : options;
}
