import { UserInputError } from '@vendure/core';
import { GraphQLError } from 'graphql';

import { ACTIVE_UNITS_SOURCE, COUNTING_UNITS, COUNT_UNIT, countParams } from './count-kpi';
import { SUPPORTED_FACT_SOURCES, SUPPORTED_UNITS } from './kpi-rules';
import type { KpiCountParams } from './types';
import { SOLD_WEIGHT_SOURCE, WEIGHT_UNIT } from './weight-kpi';

export interface KpiMeasure {
    unit: string;
    additive: boolean;
    factSource: string | null;
    countParams: KpiCountParams | null;
}

// Unit and fact source go together: a count is always of active units and is not summed across months.
export function measureOf(input: {
    unit?: string | null;
    additive: boolean;
    factSource?: string | null;
    countThresholdAmount?: number | null;
    countingUnit?: string | null;
}): KpiMeasure {
    const unit = input.unit ?? 'money';
    if (!(SUPPORTED_UNITS as readonly string[]).includes(unit)) {
        throw new UserInputError(`Unknown KPI unit ${unit}`);
    }
    const factSource = input.factSource?.trim() || null;
    if (
        factSource !== null &&
        !(SUPPORTED_FACT_SOURCES as readonly string[]).includes(factSource)
    ) {
        throw new GraphQLError(`Unknown fact source ${factSource}`, {
            extensions: { code: 'KPI_FACT_SOURCE_UNSUPPORTED' },
        });
    }
    const threshold = input.countThresholdAmount ?? null;
    if (unit === COUNT_UNIT) {
        if (factSource !== null && factSource !== ACTIVE_UNITS_SOURCE) {
            throw new UserInputError('A count KPI counts active units');
        }
        const countingUnit = input.countingUnit ?? 'partner';
        if (!(COUNTING_UNITS as readonly string[]).includes(countingUnit)) {
            throw new UserInputError(`Unknown counting unit ${countingUnit}`);
        }
        return {
            unit,
            additive: false,
            factSource: ACTIVE_UNITS_SOURCE,
            countParams: countParams(threshold, countingUnit as KpiCountParams['countingUnit']),
        };
    }
    if (unit !== COUNT_UNIT && factSource === null) {
        throw new GraphQLError('A KPI needs a fact source', {
            extensions: { code: 'KPI_FACT_SOURCE_REQUIRED' },
        });
    }
    if (unit === WEIGHT_UNIT && factSource !== null && factSource !== SOLD_WEIGHT_SOURCE) {
        throw new UserInputError('A weight KPI reads the sold weight');
    }
    if (unit !== WEIGHT_UNIT && factSource === SOLD_WEIGHT_SOURCE) {
        throw new UserInputError('The sold weight belongs to a weight KPI');
    }
    if (factSource === ACTIVE_UNITS_SOURCE || threshold !== null || input.countingUnit) {
        throw new UserInputError('Active units and a threshold belong to a count KPI');
    }
    return { unit, additive: input.additive, factSource, countParams: null };
}
