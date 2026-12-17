import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { fetchTerritories } from './territoriesList';

const TAKE = 20;

// Primary territories inside the caller's territory scope by name; the picked value carries the id.
export function territorySuggest(): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return async prefix => {
        const text = prefix.trim();
        if (!text) return [];
        const result = await fetchTerritories({
            search: text,
            filter: { type: { eq: 'primary' } },
            take: TAKE,
        });
        return result.items.map(t => groupToken(t.id, t.name));
    };
}
