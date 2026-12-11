import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { fetchPartners } from './partnersList';

const TAKE = 20;

// Partners inside the caller's partner scope by name; the picked value carries the id.
export function partnerSuggest(): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return async prefix => {
        const text = prefix.trim();
        if (!text) return [];
        const result = await fetchPartners({ filter: { name: { contains: text } }, take: TAKE });
        return result.items.map(p => groupToken(p.id, p.name));
    };
}
