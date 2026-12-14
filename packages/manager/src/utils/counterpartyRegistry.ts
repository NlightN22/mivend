// The counterparty list is a service registry: a portal entry behind its own right, not a data right.
export const REGISTRY_RIGHT = 'ReadCounterpartyRegistry';

export function counterpartyListPath(has: (permission: string) => boolean): string | undefined {
    if (has(REGISTRY_RIGHT)) return '/customers';
    return has('ReadPartners') ? '/partners' : undefined;
}
