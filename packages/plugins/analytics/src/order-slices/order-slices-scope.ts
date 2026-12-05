import type { SliceScope, TurnoverSlice } from './order-slices.types';

// A slice cut to what the viewer may see; null when nothing of it is left, so it is never sent wider than asked.
export function cutToScope(slice: TurnoverSlice, scope: SliceScope): TurnoverSlice | null {
    const asked = slice.counterpartyAnyManagerIds ?? [];
    const managers = scope.managers ? asked.filter(id => scope.managers?.has(id)) : asked;
    if (asked.length > 0 && managers.length === 0) return null;
    let customers = slice.customerIds;
    if (scope.visible) {
        const visible = scope.visible;
        // A slice defined by managers alone is narrowed to every visible customer.
        customers = customers.length
            ? customers.filter(id => visible.has(id))
            : managers.length
              ? [...visible]
              : [];
        if (customers.length === 0) return null;
    }
    if (slice.customerIds.length > 0 && customers.length === 0) return null;
    if (customers.length === 0 && managers.length === 0) return null;
    return {
        ...slice,
        customerIds: customers,
        ...(asked.length ? { counterpartyAnyManagerIds: managers } : {}),
    };
}
