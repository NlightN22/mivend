import {
    referenceColumn,
    type FilterColumn,
    type FilterOperator,
    type FilterOption,
    type FilterSuggest,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { i18n } from '../i18n';
import { ENTITY_FILTERS, type EntityKey } from './entityFilterRegistry';

export interface EntityFilterSource {
    // Server lookup (reference picker) or a local list (select picker); the list owns its data source.
    lookup?: FilterSuggest;
    options?: FilterOption[];
    serverField?: string;
    groupsLookup?: FilterSuggest;
    // The lookup returns `id:name` tokens for every operator (the filter is by id, people read the name).
    tokenValues?: boolean;
    // A key of the `ui` messages for the null member; it implies a nullable column.
    nullableLabelKey?: string;
    // The list cannot express "Not specified" for this column.
    nullable?: false;
}

export interface EntityColumnOptions extends EntityFilterSource {
    key?: string;
    label?: string;
}

export type EntityTableFilter = Pick<
    AdvancedDataTableColumn,
    | 'filterType'
    | 'filterOperators'
    | 'filterSuggest'
    | 'filterGroupSuggest'
    | 'filterTokenValues'
    | 'filterOptions'
    | 'filterField'
    | 'filterNullable'
    | 'filterNullableLabelKey'
>;

export function entityOperators(entity: EntityKey, hasGroups = false): FilterOperator[] {
    const spec = ENTITY_FILTERS[entity];
    const operators: FilterOperator[] = ['in'];
    if (spec.exclude) operators.push('notIn');
    if (spec.groups && hasGroups) {
        operators.push('inGroup', ...(spec.exclude ? (['notInGroup'] as const) : []));
    }
    return operators;
}

const isNullable = (entity: EntityKey, source: EntityFilterSource): boolean =>
    Boolean(source.nullableLabelKey) ||
    (ENTITY_FILTERS[entity].nullable && source.nullable !== false);

// Filter props a table column spreads in; the column keeps its own field, header and sort.
export function entityFilter(entity: EntityKey, source: EntityFilterSource): EntityTableFilter {
    return {
        filterType: source.lookup ? 'reference' : 'select',
        filterOperators: entityOperators(entity, Boolean(source.groupsLookup)),
        filterSuggest: source.lookup,
        filterGroupSuggest: source.lookup ? source.groupsLookup : undefined,
        filterTokenValues: source.lookup ? source.tokenValues : undefined,
        filterOptions: source.lookup ? undefined : (source.options ?? []),
        filterField: source.serverField,
        filterNullable: isNullable(entity, source) || undefined,
        filterNullableLabelKey: source.nullableLabelKey,
    };
}

// A builder column (analytics adapters) built from the same declaration as the table columns.
export function entityColumn(entity: EntityKey, source: EntityColumnOptions): FilterColumn {
    const spec = ENTITY_FILTERS[entity];
    const key = source.key ?? entity;
    const label = source.label ?? i18n.global.t(spec.labelKey);
    if (source.lookup) {
        return referenceColumn({
            key,
            label,
            lookup: source.lookup,
            serverField: source.serverField,
            contains: false,
            nullable: isNullable(entity, source) || undefined,
            exclude: spec.exclude,
            tokenValues: source.tokenValues,
            groups:
                spec.groups && source.groupsLookup ? { lookup: source.groupsLookup } : undefined,
        });
    }
    return {
        key,
        label,
        type: 'select',
        operators: entityOperators(entity),
        options: source.options ?? [],
        serverField: source.serverField,
        nullable: isNullable(entity, source) || undefined,
        nullableLabelKey: source.nullableLabelKey,
    };
}
