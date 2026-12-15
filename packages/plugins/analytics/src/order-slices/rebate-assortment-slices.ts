import type { AssortmentItemRef, RebateTurnoverFilter } from '@mivend/plugin-rebate';

import {
    MAX_IDS_PER_CALL,
    MAX_SALES_CALLS_PER_READ,
    MAX_SALES_SLICES_PER_CALL,
} from './order-slices.types';
import type { SliceCondition, TurnoverSlice } from './order-slices.types';

export interface LinkWindow {
    erpId: string;
    validFrom: Date;
    validTo: Date;
}

const CONDITION_LIST: Record<AssortmentItemRef['kind'], keyof SliceCondition> = {
    product: 'productIds',
    brand: 'manufacturerIds',
    category: 'productCategoryIds',
};

// Customers linked for the same dates share one slice per item.
export function itemSlices(
    links: LinkWindow[],
    items: AssortmentItemRef[],
    filter?: RebateTurnoverFilter,
): Array<{ slice: TurnoverSlice; item: number }> {
    const windows = new Map<string, TurnoverSlice & { validFrom: Date; validTo: Date }>();
    for (const link of links) {
        const key = `${link.validFrom.getTime()}|${link.validTo.getTime()}`;
        const window = windows.get(key);
        if (window) window.customerIds.push(link.erpId);
        else {
            windows.set(key, {
                sliceId: '',
                customerIds: [link.erpId],
                validFrom: link.validFrom,
                validTo: link.validTo,
                ...(filter?.include.length ? { includeConditions: filter.include } : {}),
                ...(filter?.exclude.length ? { excludeConditions: filter.exclude } : {}),
            });
        }
    }
    return items.flatMap((item, index) =>
        [...windows.values()].map((window, w) => ({
            item: index,
            slice: {
                ...window,
                sliceId: `${index}:${w}`,
                condition: { [CONDITION_LIST[item.kind]]: [item.erpId] },
            },
        })),
    );
}

// Calls within the limits of the service; null when the read does not fit them.
export function packItemSlices(
    slices: TurnoverSlice[],
    idsPerCondition: number,
): TurnoverSlice[][] | null {
    const calls: TurnoverSlice[][] = [];
    let ids = 0;
    for (const slice of slices) {
        const own = slice.customerIds.length + 1 + idsPerCondition;
        if (own > MAX_IDS_PER_CALL) return null;
        const call = calls[calls.length - 1];
        if (!call || call.length >= MAX_SALES_SLICES_PER_CALL || ids + own > MAX_IDS_PER_CALL) {
            calls.push([slice]);
            ids = own;
        } else {
            call.push(slice);
            ids += own;
        }
    }
    return calls.length > MAX_SALES_CALLS_PER_READ ? null : calls;
}
