import { QueryTooLargeError } from 'shared';

import {
    MAX_CALLS_PER_QUERY,
    MAX_IDS_PER_CALL,
    MAX_IDS_PER_LIST,
    MAX_SLICES_PER_CALL,
} from './order-slices.types';
import type { SliceCondition, TurnoverSlice } from './order-slices.types';

export interface WireSlice {
    slice: TurnoverSlice;
    // The id the caller gave; the wire id is internal so chunks of one slice stay unique.
    origin: string;
}

const conditionLists = (c: Partial<SliceCondition> | undefined): string[][] => [
    c?.productIds ?? [],
    c?.manufacturerIds ?? [],
    c?.manufacturerGroupIds ?? [],
    c?.productCategoryIds ?? [],
    ...(c?.propertyFilters ?? []).map(filter => filter.valueIds ?? []),
];

const idLists = (slice: TurnoverSlice): string[][] => [
    slice.customerGroupIds ?? [],
    slice.counterpartyAnyManagerIds ?? [],
    ...[
        slice.condition,
        ...(slice.includeConditions ?? []),
        ...(slice.excludeConditions ?? []),
    ].flatMap(conditionLists),
];

const idCount = (slice: TurnoverSlice): number =>
    slice.customerIds.length + idLists(slice).reduce((t, l) => t + l.length, 0);

// A slice with more customers than one list takes becomes several: customers are disjoint, so the rows add up exactly.
export function expandSlices(slices: readonly TurnoverSlice[]): WireSlice[] {
    const wire: WireSlice[] = [];
    for (const slice of slices) {
        if (idLists(slice).some(list => list.length > MAX_IDS_PER_LIST)) {
            throw new QueryTooLargeError(MAX_IDS_PER_LIST);
        }
        // A slice defined by managers alone has no customer list to cut.
        const parts = Math.max(1, Math.ceil(slice.customerIds.length / MAX_IDS_PER_LIST));
        for (let part = 0; part < parts; part += 1) {
            const i = part * MAX_IDS_PER_LIST;
            wire.push({
                origin: slice.sliceId,
                slice: {
                    ...slice,
                    sliceId: `w${wire.length}`,
                    customerIds: slice.customerIds.slice(i, i + MAX_IDS_PER_LIST),
                },
            });
        }
    }
    return wire;
}

// Calls of at most `maxSlices` slices and MAX_IDS_PER_CALL ids; more calls than the ceiling is too large, never a partial answer.
export function packCalls(
    wire: readonly WireSlice[],
    maxSlices: number = MAX_SLICES_PER_CALL,
): WireSlice[][] {
    const calls: WireSlice[][] = [];
    let current: WireSlice[] = [];
    let ids = 0;
    for (const item of wire) {
        const size = idCount(item.slice);
        if (size > MAX_IDS_PER_CALL) throw new QueryTooLargeError(MAX_IDS_PER_CALL);
        if (current.length > 0 && (current.length >= maxSlices || ids + size > MAX_IDS_PER_CALL)) {
            calls.push(current);
            current = [];
            ids = 0;
        }
        current.push(item);
        ids += size;
    }
    if (current.length > 0) calls.push(current);
    if (calls.length > MAX_CALLS_PER_QUERY) throw new QueryTooLargeError(MAX_CALLS_PER_QUERY);
    return calls;
}
