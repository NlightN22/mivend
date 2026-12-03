import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

// Friendly link params: customer, brand and product names that become an "is one of" condition.
export const ALIAS_COLUMNS: Record<string, string> = {
    customers: 'customer',
    brands: 'manufacturer',
    products: 'product',
};

export interface AnalyticsConditionsUrl {
    [key: string]: string;
    conditions: string;
    mainManager: string;
}

export const CONDITIONS_URL_DEFAULTS: AnalyticsConditionsUrl = { conditions: '', mainManager: '' };

export type AliasQuery = Record<string, string | null | (string | null)[] | undefined>;

// Repeated params are the canonical list (`?customers=A&customers=B`); one value is one name, commas stay in it.
export function aliasNames(value: AliasQuery[string]): string[] {
    const list = Array.isArray(value) ? value : [value];
    return list.map(v => (v ?? '').trim()).filter(Boolean);
}

// A shortcut param joins the same column's "is one of" condition from `conditions`; the names are not repeated.
export function conditionsFromUrl(
    url: AnalyticsConditionsUrl,
    query: AliasQuery,
    columns: FilterColumn[],
): FilterCondition[] {
    const result = conditionsFromQuery(url.conditions, columns);
    for (const [param, columnKey] of Object.entries(ALIAS_COLUMNS)) {
        const names = aliasNames(query[param]);
        if (names.length === 0 || !columns.some(c => c.key === columnKey)) continue;
        const existing = result.find(c => c.columnKey === columnKey && c.operator === 'in');
        if (existing) {
            const have = Array.isArray(existing.value) ? existing.value : [];
            existing.value = [...have, ...names.filter(n => !have.includes(n))];
        } else {
            result.push({ columnKey, operator: 'in', value: names });
        }
    }
    return result;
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
