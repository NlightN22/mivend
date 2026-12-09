import { UserInputError } from '@vendure/core';

import { assertValidDate } from './contract-edit-validation';

export type ContractStatus =
    | 'upcoming'
    | 'active'
    | 'expiring'
    | 'expired'
    | 'terminated'
    | 'unknown-term';

export interface ContractTermFields {
    isActive: boolean;
    validFrom: string | null;
    validTo: string | null;
}

// Dates are calendar days (YYYY-MM-DD); both term ends are inclusive.
export function contractStatus(
    contract: ContractTermFields,
    today: string,
    expiringDays: number,
): ContractStatus {
    if (!contract.isActive) return 'terminated';
    if (!contract.validFrom || !contract.validTo) return 'unknown-term';
    if (today < contract.validFrom) return 'upcoming';
    if (today > contract.validTo) return 'expired';
    return today >= addDays(contract.validTo, -expiringDays) ? 'expiring' : 'active';
}

export function addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

export function addMonths(date: string, months: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.toISOString().slice(0, 10);
}

export function assertValidTerm(
    validFrom: string | null | undefined,
    validTo: string | null | undefined,
    maxMonths: number,
): void {
    if (!validFrom || !validTo) {
        throw new UserInputError('The contract term (valid from and valid to) is required');
    }
    if (validTo < validFrom) {
        throw new UserInputError('The contract term ends before it starts');
    }
    if (validTo > addMonths(validFrom, maxMonths)) {
        throw new UserInputError(`The contract term exceeds the maximum of ${maxMonths} months`);
    }
}

// The business day in the process zone (TZ is set to the business zone), never the UTC date.
export function localIsoDay(now: Date = new Date()): string {
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// The code is part of the bulk result contract; the portal translates it.
export class RenewalRefusedError extends UserInputError {
    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

export interface RenewalRequest {
    termMonths?: number | null;
    validTo?: string | null;
}

export interface RenewalTerm {
    effectiveFrom: string;
    validTo: string;
}

// The new term starts the day after the old end (also for an expired contract) and is checked like any term.
export function renewalTerm(
    currentValidTo: string,
    request: RenewalRequest,
    maxMonths: number,
): RenewalTerm {
    const hasMonths = request.termMonths != null;
    const hasDate = request.validTo != null;
    if (hasMonths === hasDate) {
        throw new UserInputError('Give either the number of months or the new end date');
    }
    const effectiveFrom = addDays(currentValidTo, 1);
    let validTo: string;
    if (hasMonths) {
        const months = Number(request.termMonths);
        if (!Number.isInteger(months) || months < 1) {
            throw new UserInputError(
                'The renewal term must be a whole number of months, one or more',
            );
        }
        validTo = addDays(addMonths(effectiveFrom, months), -1);
    } else {
        validTo = String(request.validTo);
        assertValidDate(validTo);
    }
    if (validTo <= currentValidTo) {
        throw new RenewalRefusedError(
            'not_after_current',
            'The new end date must be after the current end date',
        );
    }
    if (validTo > addMonths(effectiveFrom, maxMonths)) {
        throw new RenewalRefusedError(
            'over_maximum',
            `The renewal term exceeds the maximum of ${maxMonths} months`,
        );
    }
    return { effectiveFrom, validTo };
}
