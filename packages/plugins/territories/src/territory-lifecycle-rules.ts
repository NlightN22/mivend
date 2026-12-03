import { UserInputError } from '@vendure/core';

export const MAX_TERRITORY_NAME_LENGTH = 200;

export function normalizeTerritoryName(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) throw new UserInputError('The name is required');
    if ([...trimmed].length > MAX_TERRITORY_NAME_LENGTH) {
        throw new UserInputError(`The name has at most ${MAX_TERRITORY_NAME_LENGTH} characters`);
    }
    return trimmed;
}

export interface TerritoryUsage {
    openMembers: number;
    openRules: number;
    pendingTransfers: number;
}

// A territory with customers, a range or a transfer on the way is moved or emptied first, never closed under them.
export function assertCanClose(status: string, usage: TerritoryUsage): void {
    if (status !== 'active') throw new UserInputError('The territory is already closed');
    if (usage.openMembers > 0) {
        throw new UserInputError(
            `The territory still has ${usage.openMembers} customers: transfer or close them first`,
        );
    }
    if (usage.openRules > 0) {
        throw new UserInputError('The territory still has range rules: clear its range first');
    }
    if (usage.pendingTransfers > 0) {
        throw new UserInputError(
            `The territory has ${usage.pendingTransfers} transfer requests in progress: finish or cancel them first`,
        );
    }
}

// What was ever recorded under the territory; an assignee record alone is not use, it goes with the territory.
export interface TerritoryHistory {
    members: number;
    rules: number;
    ranges: number;
    pairs: number;
    transfers: number;
    violations: number;
    plans: number;
}

export function assertCanDelete(history: TerritoryHistory): void {
    const used = Object.entries(history).filter(([, count]) => count > 0);
    if (used.length > 0) {
        throw new UserInputError(
            `The territory was used (${used.map(([name]) => name).join(', ')}): close it instead of deleting`,
        );
    }
}
