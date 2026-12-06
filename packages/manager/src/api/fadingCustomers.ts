import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    FadingCustomersDocument,
    type FadingCustomerListOptions,
    type FadingCustomersQuery,
    type FadingOutcome,
    type FadingState,
} from './generated/graphql';
import type { CoverageListQuery } from './planCoverage';

export type FadingCustomer = FadingCustomersQuery['fadingCustomers']['items'][number];
export type FadingCounts = Record<FadingState, number>;

export const FADING_STATES: readonly FadingState[] = ['ACTIVE', 'FADING', 'LOST', 'NEW'];
export const FADING_VIEWS = ['all', 'FADING', 'LOST', 'NEW', 'ACTIVE'] as const;
export type FadingView = (typeof FADING_VIEWS)[number];

export const FADING_STATE_VARIANT = {
    ACTIVE: 'success',
    FADING: 'warning',
    LOST: 'danger',
    NEW: 'info',
} as const;

export interface FadingPage {
    items: FadingCustomer[];
    totalItems: number;
    outcome: FadingOutcome;
    counts: FadingCounts;
    scopeCustomers: number;
}

// The service sorts the list; the default (largest gap first) is the one order it has no column for.
type FadingSort = NonNullable<FadingCustomerListOptions['sort']>;
const sortOf = ({ field, dir }: CoverageListQuery['sort']): FadingSort =>
    field === 'lastShipmentDate' || field === 'daysSince'
        ? { field, dir }
        : { field: 'gapsSinceLast', dir: 'DESC' };

export async function fetchFadingCustomers(
    query: CoverageListQuery,
    view: string,
): Promise<FadingPage> {
    const filter = toVendureFilter(query.conditions, query.columns);
    const list = (
        await adminApi(FadingCustomersDocument, {
            options: {
                search: query.search.trim() || undefined,
                take: query.take,
                skip: query.skip,
                states: view === 'all' ? undefined : [view as FadingState],
                filter: filter ?? undefined,
                sort: sortOf(query.sort),
            },
        })
    ).fadingCustomers;
    const counts = { ACTIVE: 0, FADING: 0, LOST: 0, NEW: 0 };
    for (const entry of list.stateCounts) counts[entry.state] = entry.customers;
    return {
        items: list.items,
        totalItems: list.totalItems,
        outcome: list.outcome,
        counts,
        scopeCustomers: list.scopeCustomers,
    };
}
