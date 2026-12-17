import { TerritoryRefusalError } from './territory-errors';

// A caller without the right to assign heads leads what the caller creates and keeps an existing head as it is.
export function assertHead(input: {
    requested: string;
    mayAssign: boolean;
    callerId: string | null;
    currentHead: string | null;
}): void {
    if (!input.requested) throw new TerritoryRefusalError('headRequired');
    if (input.mayAssign) return;
    const allowed = input.currentHead ?? input.callerId;
    if (input.requested !== allowed) throw new TerritoryRefusalError('headNotAllowed');
}

export function assertResponsible(administratorId: string): void {
    if (!administratorId) throw new TerritoryRefusalError('responsibleRequired');
}
