export type FilterType = 'string' | 'number' | 'date' | 'boolean' | 'select' | 'id' | 'reference';

export type FilterOperator =
    | 'contains'
    | 'notContains'
    | 'startsWith'
    | 'endsWith'
    | 'eq'
    | 'notEq'
    | 'isNull'
    | 'notNull'
    | 'gt'
    | 'gte'
    | 'lt'
    | 'lte'
    | 'between'
    | 'before'
    | 'after'
    | 'isTrue'
    | 'isFalse'
    | 'in'
    | 'notIn'
    | 'inGroup'
    | 'notInGroup';

// Scalar for one-value operators, `[from, to]` for between, a list for in/notIn. Dates are `YYYY-MM-DD`.
export type FilterValue = string | string[];

export interface FilterCondition {
    columnKey: string;
    operator: FilterOperator;
    value: FilterValue;
}

// Stands in for "no value" among picked values; the server mapping lives in filterToVendure.ts.
export const NOT_SPECIFIED_VALUE = '<not-specified>';

// Resolves up to 10 matching values for a typed prefix (empty = the first ones); aborts when `signal` fires.
export type FilterSuggest = (prefix: string, signal: AbortSignal) => Promise<string[]>;

export interface FilterOption {
    value: string;
    label: string;
    // Muted second element of the picker row (e.g. a count); never part of a filter chip.
    hint?: string;
}

// What a table column declares to take part in the filter builder.
export interface FilterColumn {
    key: string;
    label: string;
    type: FilterType;
    options?: FilterOption[];
    // Narrows the type's operator list, e.g. a select the server only matches by one value.
    operators?: FilterOperator[];
    // Server field when it differs from `key`.
    serverField?: string;
    // Select/reference columns: offers the "Not specified" value, sent as the server null member.
    nullable?: boolean;
    // UI label key for the null member when it means something other than "Not specified".
    nullableLabelKey?: string;
    // Number columns: multiplier from the typed value to the stored one (major to minor units).
    scale?: number;
    // String columns: typeahead for the value input; free text stays allowed.
    suggest?: FilterSuggest;
    // Reference columns: lookup of hierarchical groups; picked values are group tokens (`id:path`).
    groupSuggest?: FilterSuggest;
    // Reference columns whose lookup returns `id:name` tokens for every operator: the id is sent, the name is shown.
    tokenValues?: boolean;
}
