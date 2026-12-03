import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

// Friendly link params: comma-separated percent-encoded names that become an "is one of" condition.
export const ALIAS_COLUMNS: Record<string, string> = {
    customers: 'customer',
    brands: 'manufacturer',
    products: 'product',
};

export interface AnalyticsConditionsUrl {
    [key: string]: string;
    conditions: string;
    mainManager: string;
    customers: string;
    brands: string;
    products: string;
}

export const CONDITIONS_URL_DEFAULTS: AnalyticsConditionsUrl = {
    conditions: '',
    mainManager: '',
    customers: '',
    brands: '',
    products: '',
};

const names = (text: string): string[] => {
    try {
        return text
            .split(',')
            .map(part => decodeURIComponent(part).trim())
            .filter(Boolean);
    } catch {
        return [];
    }
};

export function conditionsFromUrl(
    url: AnalyticsConditionsUrl,
    columns: FilterColumn[],
): FilterCondition[] {
    const fromAliases = Object.entries(ALIAS_COLUMNS)
        .map(([param, columnKey]) => ({ columnKey, value: names(url[param] ?? '') }))
        .filter(a => a.value.length > 0)
        .map(
            a =>
                `${encodeURIComponent(a.columnKey)}:in:${a.value.map(encodeURIComponent).join(',')}`,
        );
    const stored = url.conditions ? [url.conditions] : [];
    return conditionsFromQuery([...stored, ...fromAliases].join(';'), columns);
}

export function conditionsToUrl(
    conditions: FilterCondition[],
    mainManagerOnly: boolean,
): AnalyticsConditionsUrl {
    return {
        ...CONDITIONS_URL_DEFAULTS,
        conditions: conditionsToQuery(conditions),
        mainManager: mainManagerOnly ? '1' : '',
    };
}
