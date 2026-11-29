import type {
    FilterColumn,
    FilterOption,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { entityColumn } from './entityFilters';

export interface DocumentExtraOptions {
    branches: FilterOption[];
    organizations: FilterOption[];
}

export const NO_EXTRA_OPTIONS: DocumentExtraOptions = { branches: [], organizations: [] };

// Filter-only entity columns of the document lists: their rows do not show the value.
export function documentExtraFilterColumns(
    options: DocumentExtraOptions,
    withOrganization: boolean,
): FilterColumn[] {
    return [
        ...(withOrganization
            ? [
                  entityColumn('organization', {
                      options: options.organizations,
                      serverField: 'organizationId',
                  }),
              ]
            : []),
        entityColumn('branch', { options: options.branches, serverField: 'branchId' }),
    ];
}
