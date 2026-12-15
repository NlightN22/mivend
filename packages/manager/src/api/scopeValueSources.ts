import type { FilterSuggest } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    groupTokenId,
    groupTokenName,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterReference';
import type { ScopeValue } from '../utils/scopeDraft';
import type { SliceInput } from '../utils/scopeSlices';
import { adminApi } from './client';
import { fetchCustomersPage } from './customers';
import { ENTITY_FILTERS, type EntityKey } from './entityFilterRegistry';
import { ScopeRegionOptionsDocument, ScopeValueOptionsDocument } from './generated/graphql';
import { fetchGlobalSearch } from './globalSearch';
import { searchCollections, searchProducts } from './territoryProduct';

export type ValueSearch = (term: string) => Promise<ScopeValue[]>;

const TAKE = 20;

const tokenSearch = (lookup: FilterSuggest): ValueSearch => {
    return async term =>
        (await lookup(term, new AbortController().signal)).map(token => ({
            id: groupTokenId(token),
            label: groupTokenName(token),
        }));
};

// Entities the filter registry owns come from it, so a picker here and a filter there never differ.
function registryLookup(entity: EntityKey): ValueSearch {
    const source = ENTITY_FILTERS[entity].source;
    if (source.kind !== 'lookup') throw new Error(`${entity} has no lookup`);
    return tokenSearch(source.lookup());
}

const counterparties: ValueSearch = async term =>
    (await fetchCustomersPage({ search: term.trim(), take: TAKE })).items.map(c => ({
        id: String(c.id),
        label: c.shortName,
    }));

const regions: ValueSearch = async term =>
    (await adminApi(ScopeRegionOptionsDocument, { search: term })).scopeRegionOptions;

const orders: ValueSearch = async term =>
    (await fetchGlobalSearch(term.trim()))
        .filter(group => group.kind === 'order')
        .flatMap(group => group.items)
        .map(item => ({ id: item.id, label: item.number || item.title }));

// Attribute directories come from the scope API, which needs no right over the directory's own screens.
export const fetchScopeValues = async (sliceKey: string, search: string): Promise<ScopeValue[]> =>
    (await adminApi(ScopeValueOptionsDocument, { sliceKey, search })).scopeValueOptions;

const directory =
    (sliceKey: string): ValueSearch =>
    async term =>
        term.trim() ? fetchScopeValues(sliceKey, term) : [];

export function searchFor(input: SliceInput | 'order'): ValueSearch | null {
    switch (input) {
        case 'group':
            return directory('counterparty.group');
        case 'partner':
            return registryLookup('partner');
        case 'counterparty':
            return counterparties;
        case 'territory':
            return directory('counterparty.territory');
        case 'region':
            return regions;
        case 'product':
            return searchProducts;
        case 'brand':
            return directory('product.brand');
        case 'category':
            return searchCollections;
        case 'order':
            return orders;
        default:
            return null;
    }
}
