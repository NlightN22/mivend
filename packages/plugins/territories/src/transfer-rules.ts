import { UserInputError } from '@vendure/core';

import { assertIsoDay, findOverlap, todayIso } from './date-rules';
import type { DatedRecord } from './date-rules';

export interface MoveRecord extends DatedRecord {
    id: number;
    territoryId: number;
    counterpartyId: number;
}

export interface MovePlan {
    closeIds: number[];
    problems: string[];
}

// A head responsible for both territories moves counterparties without an approval.
export function needsApproval(fromHeadId: string, toHeadId: string): boolean {
    return fromHeadId !== toHeadId;
}

// An approval that arrives after the date moves the counterparties on the day it is applied.
export function applyDateFor(effectiveDate: string, today: string = todayIso()): string {
    return effectiveDate > today ? effectiveDate : today;
}

export function assertEffectiveDate(value: string, today: string = todayIso()): string {
    assertIsoDay(value, 'effectiveDate');
    if (value < today) throw new UserInputError('The effective date cannot be in the past');
    return value;
}

// Close the open record in the source territory at the day and open the new one from it: no gap, no overlap.
export function planMove(
    records: readonly MoveRecord[],
    counterpartyIds: readonly number[],
    fromTerritoryId: number,
    day: string,
): MovePlan {
    const closeIds: number[] = [];
    const problems: string[] = [];
    for (const counterpartyId of counterpartyIds) {
        const own = records.filter(record => record.counterpartyId === counterpartyId);
        const open = own.find(
            record => record.territoryId === fromTerritoryId && record.validTo === null,
        );
        if (!open) {
            problems.push(`Counterparty ${counterpartyId} is not a current member of the source`);
        } else if (day <= open.validFrom) {
            problems.push(`Counterparty ${counterpartyId} joined the source on or after ${day}`);
        } else if (
            findOverlap(
                own.filter(record => record.id !== open.id),
                { validFrom: day, validTo: null },
            )
        ) {
            problems.push(`Counterparty ${counterpartyId} has a record that overlaps from ${day}`);
        } else {
            closeIds.push(open.id);
        }
    }
    return { closeIds, problems };
}
