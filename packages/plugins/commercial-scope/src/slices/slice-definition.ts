import type { FieldSpec } from 'shared';

import type {
    Freshness,
    MissingMeaning,
    SliceContext,
    SliceValueType,
    SubjectType,
} from '../types';

export interface SliceDefinition {
    key: string;
    nameKey: string;
    subject: SubjectType;
    context: SliceContext;
    valueType: SliceValueType;
    unit: string | null;
    operators: readonly string[];
    // Fixed SQL on the subject alias, never built from input; the engine adds the operators.
    field: Omit<FieldSpec, 'operators'>;
    // Resolver id: where the value comes from, never SQL text.
    source: string;
    // Permission needed to use the slice in a scope; null means ManageCommercialScope alone.
    access: string | null;
    freshness: Freshness;
    freshnessMaxAgeHours: number | null;
    missingMeaning: MissingMeaning;
    // Fixed SQL returning the date of the data behind an aggregate; absent for live columns.
    dataDateSql?: string;
}

export const MEMBER_OPERATORS = ['in', 'notIn'] as const;
export const NUMBER_OPERATORS = ['gt', 'gte', 'lt', 'lte', 'between'] as const;

type Plain = Pick<SliceDefinition, 'key' | 'subject' | 'context' | 'valueType' | 'field'> &
    Partial<SliceDefinition>;

export function slice(input: Plain): SliceDefinition {
    return {
        nameKey: `commercialScope.slice.${input.key}`,
        unit: null,
        operators: MEMBER_OPERATORS,
        source: `filter-engine:${input.key}`,
        access: null,
        freshness: 'live',
        freshnessMaxAgeHours: null,
        missingMeaning: 'no_match',
        ...input,
    };
}
