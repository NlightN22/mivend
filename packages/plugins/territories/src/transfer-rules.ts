import { findOverlap } from './date-rules';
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
