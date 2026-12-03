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

// A table filter takes no list or suggest of its own: the registry owns the source of every entity.
export interface EntityFilterOptions {
    // The list's own name of the server field when it differs from the registry's canonical one.
    serverField?: string;
    // A key of the `ui` messages for the null member; it implies a nullable column.
    nullableLabelKey?: string;
    // The list cannot express "Not specified" for this column.
    nullable?: false;
}

export interface EnumEntityOptions extends EntityFilterOptions {
    options?: FilterOption[];
}

// The analytics reports resolve typed names inside the viewer's scope, so they bring their own lookup.
export interface ReportLookup {
    lookup: FilterSuggest;
    groupsLookup?: FilterSuggest;
}

export interface EntityColumnOptions extends EnumEntityOptions {
    key?: string;
    label?: string;
    report?: ReportLookup;
}

export type EnumEntity = 'orderStatus';
export type ReportEntity = 'product' | 'manufacturer' | 'warehouse';
export type TableEntity = Exclude<EntityKey, ReportEntity>;
export type ColumnEntity = Exclude<EntityKey, 'customerGroup'>;
type OptionsOf<E extends EntityKey> = E extends EnumEntity
    ? EnumEntityOptions
    : EntityFilterOptions;

export const ENTITY_TAG: unique symbol = Symbol('entity');

export interface EntityTagged {
    [ENTITY_TAG]?: EntityKey;
}

export type EntityTableFilter = EntityTagged &
    Pick<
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

export type EntityBuilderColumn = FilterColumn & EntityTagged;

export function entityOperators(entity: EntityKey, hasGroups = false): FilterOperator[] {
    const spec = ENTITY_FILTERS[entity];
    const operators: FilterOperator[] = ['in'];
    if (spec.exclude) operators.push('notIn');
    if (spec.groups && hasGroups) {
        operators.push('inGroup', ...(spec.exclude ? (['notInGroup'] as const) : []));
    }
    return operators;
}

const isNullable = (entity: EntityKey, o: EntityFilterOptions): boolean =>
    Boolean(o.nullableLabelKey) || (ENTITY_FILTERS[entity].nullable && o.nullable !== false);

// Filter props a table column spreads in; the column keeps its own field, header and sort.
export function entityFilter<E extends TableEntity>(
    entity: E,
    ...[o = {}]: [OptionsOf<E>?]
): EntityTableFilter {
    const spec = ENTITY_FILTERS[entity];
    const { source } = spec;
    const common = {
        [ENTITY_TAG]: entity,
        filterField: o.serverField ?? (entity === 'customerGroup' ? spec.serverField : undefined),
        filterNullable: isNullable(entity, o) || undefined,
        filterNullableLabelKey: o.nullableLabelKey,
    };
    if (source.kind !== 'lookup') {
        const list = (o as EnumEntityOptions).options;
        return {
            ...common,
            filterType: 'select',
            filterOperators: entityOperators(entity),
            filterOptions: list ?? [],
        };
    }
    return {
        ...common,
        filterType: 'reference',
        filterOperators:
            entity === 'customerGroup'
                ? ['inGroup', 'notInGroup']
                : entityOperators(entity, Boolean(source.groupsLookup)),
        filterSuggest: source.lookup(),
        filterGroupSuggest: source.groupsLookup?.(),
        filterTokenValues: source.tokenValues,
    };
}

// A builder column (analytics, URL restore) built from the same registry entry as the table columns.
export function entityColumn(
    entity: ColumnEntity,
    o: EntityColumnOptions = {},
): EntityBuilderColumn {
    const spec = ENTITY_FILTERS[entity];
    const { source } = spec;
    const key = o.key ?? entity;
    const label = o.label ?? i18n.global.t(spec.labelKey);
    const nullable = isNullable(entity, o) || undefined;
    const lookup = o.report?.lookup ?? (source.kind === 'lookup' ? source.lookup() : undefined);
    if (lookup) {
        const groupsLookup = o.report
            ? o.report.groupsLookup
            : source.kind === 'lookup'
              ? source.groupsLookup?.()
              : undefined;
        return {
            ...referenceColumn({
                key,
                label,
                lookup,
                serverField: o.serverField,
                contains: false,
                nullable,
                exclude: spec.exclude,
                tokenValues: source.kind === 'lookup' ? source.tokenValues : undefined,
                groups: spec.groups && groupsLookup ? { lookup: groupsLookup } : undefined,
            }),
            [ENTITY_TAG]: entity,
        };
    }
    return {
        key,
        label,
        type: 'select',
        operators: entityOperators(entity),
        options: o.options ?? [],
        serverField: o.serverField,
        nullable,
        nullableLabelKey: o.nullableLabelKey,
        [ENTITY_TAG]: entity,
    };
}

// Fills the shared option lists of the tagged columns; call it inside the computed that builds the table columns.
export function withEntityOptions<T extends AdvancedDataTableColumn & EntityTagged>(
    columns: T[],
): T[] {
    return columns.map(c => {
        const source = c[ENTITY_TAG] ? ENTITY_FILTERS[c[ENTITY_TAG]].source : undefined;
        return source?.kind === 'options' ? { ...c, filterOptions: source.options().value } : c;
    });
}

export function withEntityColumnOptions<T extends EntityBuilderColumn>(columns: T[]): T[] {
    return columns.map(c => {
        const source = c[ENTITY_TAG] ? ENTITY_FILTERS[c[ENTITY_TAG]].source : undefined;
        return source?.kind === 'options' ? { ...c, options: source.options().value } : c;
    });
}
