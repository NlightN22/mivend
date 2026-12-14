export const OWNERSHIPS = ['all', 'mine', 'team'] as const;
export type Ownership = (typeof OWNERSHIPS)[number];

export const toOwnership = (value: unknown): Ownership =>
    OWNERSHIPS.find(o => o === value) ?? 'all';

// The server reads a missing argument as "all available".
export const ownershipArg = (ownership: Ownership): string | undefined =>
    ownership === 'all' ? undefined : ownership;
