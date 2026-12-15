import type { ScopeSubject } from './scopeSlices';

const RIGHT: Partial<Record<ScopeSubject, string>> = {
    counterparty: 'ReadCounterparty',
    partner: 'ReadPartners',
    order: 'ReadOrder',
};

// The server's rule: without the right a preview is a count, with no names and no check of one record.
export const seesScopeSubjects = (
    has: (permission: string) => boolean,
    subject: ScopeSubject,
): boolean => {
    const right = RIGHT[subject];
    return !right || has(right);
};
