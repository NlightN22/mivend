import type { OrderStatusDictionary } from './order-status-dictionary';

export interface PostingState {
    erpStatus: string | null;
    erpIsPosted: boolean | null;
    erpStatusBeforeUnposted: string | null;
    erpMarkedForDeletion?: boolean | null;
}

export interface PostingPlan {
    status: string | null;
    // undefined leaves the stored value; null clears it.
    facts: {
        erpIsPosted?: boolean | null;
        erpStatusBeforeUnposted?: string | null;
        erpMarkedForDeletion?: boolean;
    };
}

export const NEW_ORDER_POSTING: PostingState = {
    erpStatus: null,
    erpIsPosted: null,
    erpStatusBeforeUnposted: null,
};

// Not posted cancels and remembers the old status; posted restores it. A genuine ERP cancel is reopened only by a
// shipped or delivered status (a posted sale); any other later event leaves it cancelled.
export function planExternalStatus(
    current: PostingState,
    incoming: string | null,
    isPosted: boolean | null | undefined,
    dictionary: OrderStatusDictionary,
    markedForDeletion?: boolean | null,
): PostingPlan {
    const marked = markedForDeletion ?? current.erpMarkedForDeletion;
    const unmarked =
        current.erpMarkedForDeletion === true && markedForDeletion === false && isPosted !== false;
    const effectivePosted = marked === true ? false : unmarked ? true : isPosted;
    const plan = planPosting(current, incoming, effectivePosted, dictionary);
    return typeof markedForDeletion === 'boolean'
        ? { ...plan, facts: { ...plan.facts, erpMarkedForDeletion: markedForDeletion } }
        : plan;
}

// A deletion mark acts like not posted; a stored mark also holds the order cancelled when a later event
// (order state) carries no mark of its own.
function planPosting(
    current: PostingState,
    incoming: string | null,
    isPosted: boolean | null | undefined,
    dictionary: OrderStatusDictionary,
): PostingPlan {
    const cancelledNow = dictionary.has(current.erpStatus, 'cancelled');
    if (incoming !== null && dictionary.has(incoming, 'cancelled')) {
        return {
            status: cancelledNow ? null : incoming,
            facts: { erpIsPosted: null, erpStatusBeforeUnposted: null },
        };
    }
    if (isPosted === false) {
        if (cancelledNow) {
            return {
                status: null,
                facts: current.erpIsPosted === false ? { erpIsPosted: false } : {},
            };
        }
        return {
            status: dictionary.codeWith('cancelled'),
            facts: { erpIsPosted: false, erpStatusBeforeUnposted: current.erpStatus },
        };
    }
    if (isPosted === true && current.erpIsPosted === false && cancelledNow) {
        return {
            status:
                current.erpStatusBeforeUnposted ??
                incoming ??
                dictionary.codeWith('externalDefault'),
            facts: { erpIsPosted: true, erpStatusBeforeUnposted: null },
        };
    }
    if (cancelledNow && current.erpIsPosted !== false && incoming !== null) {
        if (dictionary.has(incoming, 'shipped') || dictionary.has(incoming, 'delivered')) {
            return { status: incoming, facts: isPosted === true ? { erpIsPosted: true } : {} };
        }
    }
    return {
        status: nextExternalErpStatus(current.erpStatus, incoming, dictionary),
        facts: isPosted === true ? { erpIsPosted: true } : {},
    };
}

// Same forward-only rule as mivend orders. Null means "leave as is".
export function nextExternalErpStatus(
    current: string | null | undefined,
    derived: string | null,
    dictionary: OrderStatusDictionary,
): string | null {
    if (derived === null || dictionary.has(current, 'cancelled')) return null;
    if (dictionary.has(derived, 'cancelled')) return derived;
    return dictionary.canAdvance(current, derived) ? derived : null;
}

// An external order whose status cannot be derived is "unknown" only while the ERP may still hold something for it;
// with no live reserve and no deadline it has no active reserve, which is not a claim of waiting for shipment.
export function underivedExternalStatus(
    dictionary: OrderStatusDictionary,
    hasReserveSignal: boolean,
): string {
    return dictionary.codeWith(hasReserveSignal ? 'externalDefault' : 'externalNoReserve');
}
