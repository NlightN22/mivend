import { assertIsoDay } from 'shared';

import { PartnerRefusalError } from '../partner-errors';

export interface OwnerRecord {
    id: number;
    positionId: number;
    validFrom: string;
    validTo: string | null;
}

export interface OwnerChangePlan {
    deleteId: number | null;
    closeId: number | null;
    closeAt: string | null;
    insert: { positionId: number; validFrom: string } | null;
}

// One chain per partner: a change closes the open record at its date and opens the next, so periods never overlap.
// A change on the day the open record started corrects it: that record never governed a full day and is replaced.
// positionId null clears the individual assignment; the territory owner applies from the date.
export function planOwnerChange(
    records: readonly OwnerRecord[],
    positionId: number | null,
    from: string,
    today: string,
): OwnerChangePlan {
    assertIsoDay(from, 'date');
    const latest = [...records].sort((a, b) => a.validFrom.localeCompare(b.validFrom)).pop();
    const open = latest && latest.validTo === null ? latest : null;
    if (from < today) throw new PartnerRefusalError('ownerDateInvalid');
    if (latest && from < latest.validFrom) throw new PartnerRefusalError('ownerDateInvalid');
    if (latest && latest.validTo !== null && from < latest.validTo) {
        throw new PartnerRefusalError('ownerDateInvalid');
    }
    if (open && open.positionId === positionId) throw new PartnerRefusalError('ownerUnchanged');
    if (positionId === null && !open) throw new PartnerRefusalError('ownerNotAssigned');
    const insert = positionId === null ? null : { positionId, validFrom: from };
    if (open && open.validFrom === from) {
        return { deleteId: open.id, closeId: null, closeAt: null, insert };
    }
    return {
        deleteId: null,
        closeId: open ? open.id : null,
        closeAt: open ? from : null,
        insert,
    };
}
