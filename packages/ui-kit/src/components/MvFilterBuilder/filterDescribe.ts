import {
    NOT_SPECIFIED_VALUE,
    type FilterColumn,
    type FilterCondition,
    type FilterOperator,
} from './filterBuilderTypes';
import { groupTokenName } from './filterReference';
import {
    isGroupOperator,
    operatorChipLabel,
    operatorValueKind,
    type OperatorUiLabel,
} from './filterOperators';

function displayDate(iso: string): string {
    const [y, m, d] = iso.split('-');
    return y && m && d ? `${d}.${m}.${y}` : iso;
}

function displayOne(
    column: FilterColumn,
    value: string,
    operator: FilterOperator,
    uiLabel?: OperatorUiLabel,
): string {
    if (value === NOT_SPECIFIED_VALUE) {
        const key = column.nullableLabelKey;
        if (key) return uiLabel?.(key, key) ?? key;
        return uiLabel?.('notSpecified', 'Not specified') ?? 'Not specified';
    }
    if (column.type === 'reference' && (isGroupOperator(operator) || column.tokenValues))
        return groupTokenName(value);
    if (column.type === 'date') return displayDate(value);
    return column.options?.find(o => o.value === value)?.label ?? value;
}

// The chip text, e.g. `Total > 1000` or `Status is any of Shipped, Delivered`.
export function describeCondition(
    condition: FilterCondition,
    column: FilterColumn,
    uiLabel?: OperatorUiLabel,
): string {
    const op = operatorChipLabel(column, condition.operator, uiLabel);
    const kind = operatorValueKind(condition.operator);
    if (kind === 'none') return `${column.label} ${op}`;
    const values = Array.isArray(condition.value) ? condition.value : [condition.value];
    const shown = values.map(v => displayOne(column, v, condition.operator, uiLabel));
    if (kind === 'range') return `${column.label} ${shown[0]} – ${shown[1]}`;
    return `${column.label} ${op} ${shown.join(', ')}`;
}
