import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildActivationColumns } from '../components/bulk-operations/activationColumns';
import { READINESS_VALUES } from '../components/bulk-operations/activationReadiness';
import type { CounterpartyFilterParameter } from './generated/graphql';

export interface ActivationFilters {
    search: string;
    view: string;
    conditions: FilterCondition[];
}

export const BLANK_ACTIVATION_FILTERS: ActivationFilters = {
    search: '',
    view: 'all',
    conditions: [],
};

export const ACTIVATION_VIEWS = [
    { key: 'all' },
    ...READINESS_VALUES.map(value => ({ key: value })),
];

export const ACTIVATION_FILTER_COLUMNS = toFilterColumns(buildActivationColumns([]));

export function readinessOfView(view: string): string | undefined {
    return READINESS_VALUES.find(v => v === view);
}

export function conditionsToCounterpartyFilter(
    conditions: FilterCondition[],
): CounterpartyFilterParameter {
    return toVendureFilter(conditions, ACTIVATION_FILTER_COLUMNS) as CounterpartyFilterParameter;
}

export function activationConditionsToUrl(conditions: FilterCondition[]): string {
    return conditionsToQuery(conditions);
}

export function activationConditionsFromUrl(value: string): FilterCondition[] {
    return conditionsFromQuery(value, ACTIVATION_FILTER_COLUMNS);
}
