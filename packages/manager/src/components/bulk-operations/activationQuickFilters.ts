import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

// The quick pickers are views onto the Filter builder's conditions, so URL sync and saved views need nothing extra.
export function quickValues(conditions: FilterCondition[], columnKey: string): string[] {
    const found = conditions.find(c => c.columnKey === columnKey && c.operator === 'in');
    return Array.isArray(found?.value) ? found.value : [];
}

export function withQuickValues(
    conditions: FilterCondition[],
    columnKey: string,
    values: string[],
): FilterCondition[] {
    const rest = conditions.filter(c => !(c.columnKey === columnKey && c.operator === 'in'));
    return values.length ? [...rest, { columnKey, operator: 'in', value: values }] : rest;
}
