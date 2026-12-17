import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { searchBrands } from './territoryProduct';

// Brands by typed name, a bounded server search; the picked value carries the brand id.
export function brandSuggest(): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return async prefix => {
        const text = prefix.trim();
        if (!text) return [];
        return (await searchBrands(text)).map(b => groupToken(b.id, b.label));
    };
}
