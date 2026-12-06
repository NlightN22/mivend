import { UserInputError } from '@vendure/core';
import type { UnitSort } from '@mivend/plugin-analytics';

import type { FadingListOptions } from './fading.types';

// The service sorts and pages; only the orders it offers are accepted. No sort means the worst gap first.
export function toUnitSort(sort: FadingListOptions['sort']): UnitSort {
    if (!sort) return 'GAPS_SINCE_LAST_DESC';
    const asc = sort.dir === 'ASC';
    if (sort.field === 'lastShipmentDate') return asc ? 'LAST_SHIPMENT_ASC' : 'LAST_SHIPMENT_DESC';
    if (sort.field === 'daysSince') return asc ? 'LAST_SHIPMENT_DESC' : 'LAST_SHIPMENT_ASC';
    if (sort.field === 'gapsSinceLast' && !asc) return 'GAPS_SINCE_LAST_DESC';
    throw new UserInputError(`Cannot sort by "${sort.field}" ${sort.dir}`);
}

// "-12.50" to -1250, exact: the amount is a decimal string, never a float.
export function decimalToMinor(value: string): number {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
    if (!match) throw new UserInputError('Unreadable amount from the analytics service');
    const minor = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
    return match[1] ? -minor : minor;
}
