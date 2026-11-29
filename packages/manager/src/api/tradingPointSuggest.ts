import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import { TradingPointFilterSuggestionsDocument } from './generated/graphql';

// The server answers only from points of customers the caller may list; the picked value carries the id.
export function tradingPointSuggest(): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return async (prefix, signal) => {
        const data = await adminApi(TradingPointFilterSuggestionsDocument, { prefix }, { signal });
        return data.tradingPointFilterSuggestions.map(p => groupToken(p.id, p.name));
    };
}
