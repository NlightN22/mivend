import { UserInputError } from '@vendure/core';

import { ACTIVE_UNITS_SOURCE, COUNTING_UNITS, COUNT_UNIT, countParams } from './count-kpi';
import { SUPPORTED_FACT_SOURCES, SUPPORTED_UNITS } from './kpi-rules';
import type { KpiCountParams } from './types';

export interface KpiMeasure {
    unit: string;
    additive: boolean;
    factSource: string | null;
    countParams: KpiCountParams | null;
}

// Unit and fact source go together: a count is always of active units and never adds up.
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
    const factSource = input.factSource ?? null;
    if (
        factSource !== null &&
        !(SUPPORTED_FACT_SOURCES as readonly string[]).includes(factSource)
    ) {
        throw new UserInputError(`Unknown fact source ${factSource}`);
    }
    const threshold = input.countThresholdAmount ?? null;
    if (unit === COUNT_UNIT) {
        if (factSource !== null && factSource !== ACTIVE_UNITS_SOURCE) {
            throw new UserInputError('A count KPI counts active units');
        }
        const countingUnit = input.countingUnit ?? 'counterparty';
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
    if (factSource === ACTIVE_UNITS_SOURCE || threshold !== null || input.countingUnit) {
        throw new UserInputError('Active units and a threshold belong to a count KPI');
    }
    return { unit, additive: input.additive, factSource, countParams: null };
}
