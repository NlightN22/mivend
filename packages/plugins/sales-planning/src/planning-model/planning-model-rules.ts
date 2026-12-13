import { UserInputError } from '@vendure/core';

export const PERIOD_GRANULARITY = 'month';
export const MAX_MODEL_NAME = 200;

export interface KindDimensionRule {
    dimension: string;
    required: boolean;
    isPeriod: boolean;
}

export interface ModelDimensionInput {
    dimension: string;
    required: boolean;
}

// Dimensions are given in key order; the period (month) comes first and every dimension the kind requires is required.
export function dimensionProblems(
    rules: readonly KindDimensionRule[],
    dimensions: readonly ModelDimensionInput[],
): string[] {
    const byCode = new Map(rules.map(rule => [rule.dimension, rule]));
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const { dimension, required } of dimensions) {
        const rule = byCode.get(dimension);
        if (!rule) problems.push(`Dimension ${dimension} is not allowed for this kind`);
        else if (rule.required && !required)
            problems.push(`Dimension ${dimension} is required by this kind`);
        if (seen.has(dimension)) problems.push(`Dimension ${dimension} is given twice`);
        seen.add(dimension);
    }
    for (const rule of rules) {
        if (rule.required && !seen.has(rule.dimension))
            problems.push(`Dimension ${rule.dimension} is missing`);
    }
    const periods = rules.filter(rule => rule.isPeriod).map(rule => rule.dimension);
    if (periods.length > 0 && dimensions[0]?.dimension !== periods[0])
        problems.push(`The period dimension ${periods[0]} must come first`);
    return problems;
}

export function assertDimensions(
    rules: readonly KindDimensionRule[],
    dimensions: readonly ModelDimensionInput[],
): void {
    const problems = dimensionProblems(rules, dimensions);
    if (problems.length > 0) throw new UserInputError(problems.join('; '));
}
