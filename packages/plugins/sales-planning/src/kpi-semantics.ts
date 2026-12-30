import { UserInputError } from '@vendure/core';

export const TIME_SEMANTICS = ['business_date'] as const;
export const ATTRIBUTION_POLICIES = ['primary_owner_by_date'] as const;
export const KPI_DIMENSIONS = ['partner', 'territory', 'manager'] as const;

export interface KpiSemanticsInput {
    timeSemantics?: string | null;
    attributionPolicy?: string | null;
    supportedDimensions?: string[] | null;
}

export interface KpiSemantics {
    timeSemantics: string;
    attributionPolicy: string;
    supportedDimensions: string[];
}

const oneOf = (
    value: string | null | undefined,
    allowed: readonly string[],
    fallback: string,
    what: string,
): string => {
    const chosen = value ?? fallback;
    if (!allowed.includes(chosen)) throw new UserInputError(`Unknown ${what}`);
    return chosen;
};

// Where the value is not given an edit keeps what the metric had; a create takes the defaults.
export function kpiSemantics(input: KpiSemanticsInput, current?: KpiSemantics): KpiSemantics {
    const dimensions = input.supportedDimensions ??
        current?.supportedDimensions ?? [...KPI_DIMENSIONS];
    if (
        !dimensions.length ||
        dimensions.some(d => !(KPI_DIMENSIONS as readonly string[]).includes(d))
    ) {
        throw new UserInputError('Unknown KPI dimension');
    }
    return {
        timeSemantics: oneOf(
            input.timeSemantics,
            TIME_SEMANTICS,
            current?.timeSemantics ?? TIME_SEMANTICS[0],
            'time semantics',
        ),
        attributionPolicy: oneOf(
            input.attributionPolicy,
            ATTRIBUTION_POLICIES,
            current?.attributionPolicy ?? ATTRIBUTION_POLICIES[0],
            'attribution policy',
        ),
        supportedDimensions: [...new Set(dimensions)],
    };
}
