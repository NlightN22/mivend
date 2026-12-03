import { ref, watch, type Ref } from 'vue';
import type {
    FilterColumn,
    FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';
import {
    ALIAS_COLUMNS,
    CONDITIONS_URL_DEFAULTS,
    conditionsFromUrl,
    conditionsToUrl,
    type AnalyticsConditionsUrl,
} from '../api/analyticsUrlFilters';
import { useRoute } from 'vue-router';
import { useUrlSyncedState } from './useUrlSyncedState';

// One URL for a report: period/granularity/dimension plus the builder conditions; the URL wins over defaults.
export function useAnalyticsUrlFilters<F extends Record<string, string>>(options: {
    filters: Ref<F>;
    conditions: Ref<FilterCondition[]>;
    mainManagerOnly: Ref<boolean>;
    columns: FilterColumn[];
    prefix?: string;
}): void {
    const { filters, conditions, mainManagerOnly } = options;
    const defaults = { ...filters.value } as F;
    const shortcuts = Object.fromEntries(Object.keys(ALIAS_COLUMNS).map(k => [k, '']));
    const all = { ...defaults, ...CONDITIONS_URL_DEFAULTS, ...shortcuts };
    const urlState = useUrlSyncedState(all, options.prefix ?? '');
    const page = ref(1);
    const read = { ...all };
    urlState.fromQuery(read, page);
    for (const key of Object.keys(defaults) as (keyof F)[]) filters.value[key] = read[key];
    const query = useRoute().query;
    const prefix = options.prefix ?? '';
    const aliases = Object.fromEntries(
        Object.keys(ALIAS_COLUMNS).map(param => [param, query[prefix + param]]),
    );
    conditions.value = conditionsFromUrl(
        read as unknown as AnalyticsConditionsUrl,
        aliases,
        options.columns,
    );
    mainManagerOnly.value = read.mainManager === '1';

    watch(
        [filters, conditions, mainManagerOnly],
        () =>
            urlState.toQuery(
                { ...filters.value, ...conditionsToUrl(conditions.value, mainManagerOnly.value) },
                page,
            ),
        { deep: true },
    );
}
