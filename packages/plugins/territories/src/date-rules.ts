import { UserInputError } from '@vendure/core';

export interface DatedRecord {
    validFrom: string;
    validTo: string | null;
}

// The database CURRENT_DATE runs in UTC; a local-time date here would run ahead of it for hours.
export function todayIso(now: Date = new Date()): string {
    return now.toISOString().slice(0, 10);
}

// Half-open ranges [from, to); an open record has no end.
export function overlaps(a: DatedRecord, b: DatedRecord): boolean {
    return (
        (a.validTo === null || b.validFrom < a.validTo) &&
        (b.validTo === null || a.validFrom < b.validTo)
    );
}

export function isCurrent(record: DatedRecord, day: string): boolean {
    return record.validFrom <= day && (record.validTo === null || day < record.validTo);
}

export function assertCloseDate(record: DatedRecord, validTo: string): void {
    if (record.validTo !== null) throw new UserInputError('The record is already closed');
    if (validTo <= record.validFrom) {
        throw new UserInputError('The end date must be after the start date');
    }
}

export function findOverlap<T extends DatedRecord>(
    existing: readonly T[],
    next: DatedRecord,
): T | undefined {
    return existing.find(record => overlaps(record, next));
}
