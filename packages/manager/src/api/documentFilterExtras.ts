import { entityColumn, type EntityBuilderColumn } from './entityFilters';

// The point is filtered by its id; the picked value carries the id and the name.
export const tradingPointFilterColumn = (): EntityBuilderColumn =>
    entityColumn('tradingPoint', { serverField: 'tradingPointId' });

// Filter-only entity columns of the document lists: their rows do not show the value.
export function documentExtraFilterColumns(withOrganization: boolean): EntityBuilderColumn[] {
    return [
        ...(withOrganization
            ? [entityColumn('organization', { serverField: 'organizationId' })]
            : []),
        tradingPointFilterColumn(),
        entityColumn('branch', { serverField: 'branchId' }),
    ];
}
