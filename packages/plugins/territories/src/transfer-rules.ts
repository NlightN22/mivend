import { findOverlap } from './date-rules';
import type { DatedRecord } from './date-rules';

export interface MoveRecord extends DatedRecord {
    id: number;
    territoryId: number;
    partnerId: number;
}

export interface MovePlan {
    closeIds: number[];
    // Records that started on the day itself: the move corrects them, they never covered an earlier day.
    removeIds: number[];
    problems: string[];
}

// Close the open record in the source territory at the day and open the new one from it: no gap, no overlap.
export function planMove(
    records: readonly MoveRecord[],
    partnerIds: readonly number[],
    fromTerritoryId: number,
    day: string,
): MovePlan {
    const closeIds: number[] = [];
    const removeIds: number[] = [];
    const problems: string[] = [];
    for (const partnerId of partnerIds) {
        const own = records.filter(record => record.partnerId === partnerId);
        const open = own.find(
            record => record.territoryId === fromTerritoryId && record.validTo === null,
        );
        if (!open) {
            problems.push(`Partner ${partnerId} is not a current member of the source`);
        } else if (day < open.validFrom) {
            problems.push(`Partner ${partnerId} joins the source only on ${open.validFrom}`);
        } else if (
            findOverlap(
                own.filter(record => record.id !== open.id),
                { validFrom: day, validTo: null },
            )
        ) {
            problems.push(`Partner ${partnerId} has a record that overlaps from ${day}`);
        } else if (day === open.validFrom) {
            removeIds.push(open.id);
        } else {
            closeIds.push(open.id);
        }
    }
    return { closeIds, removeIds, problems };
}
