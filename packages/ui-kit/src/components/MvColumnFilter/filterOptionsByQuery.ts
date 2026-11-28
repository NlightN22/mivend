import { foldKey, MatchRank, rankMatch, searchVariants } from 'shared/src/lang-search';
import type { ColumnFilterOption } from './columnFilterTypes';

export const SEARCHABLE_OPTION_COUNT = 8;

// The single hook for local query matching: the shared language-forgiving matcher, best matches first.
export function filterOptionsByQuery<T extends ColumnFilterOption>(
    options: T[],
    query: string,
): T[] {
    const variants = searchVariants(query);
    if (!variants.length) return query.trim() ? [] : options;
    return options
        .map((option, index) => ({
            option,
            index,
            rank: rankMatch(foldKey(option.label), variants),
        }))
        .filter(m => m.rank !== MatchRank.None)
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map(m => m.option);
}
