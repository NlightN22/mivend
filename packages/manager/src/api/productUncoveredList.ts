import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { MIN_NAME_PART } from './territoryProductRules';
import type { ProductUncoveredListOptions } from './generated/graphql';

export interface UncoveredFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_UNCOVERED_FILTERS: UncoveredFilters = { search: '', conditions: [] };

export const UNCOVERED_SORT_FIELDS = ['name', 'uncovered'];

export function toUncoveredOptions(
    filters: UncoveredFilters,
    columns: FilterColumn[],
): Pick<ProductUncoveredListOptions, 'filter' | 'search'> {
    // The server refuses a shorter term, so a short one is not sent yet.
    const search = filters.search.trim();
    return {
        filter: toVendureFilter(filters.conditions, columns),
        search: search.length >= MIN_NAME_PART ? search : undefined,
    };
}
