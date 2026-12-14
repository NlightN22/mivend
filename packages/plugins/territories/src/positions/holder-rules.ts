import { assertIsoDay } from 'shared';

import { TerritoryRefusalError } from '../territory-errors';

export interface HolderChainRecord {
    id: number;
    administratorId: string;
    validFrom: string;
    validTo: string | null;
}

export interface HolderChangePlan {
    deleteId: number | null;
    closeId: number | null;
    closeAt: string | null;
    insert: { administratorId: string; validFrom: string } | null;
}

// One chain per position: a change closes the open record at its date and opens the next. A change on the day the
// open record started corrects it. administratorId null vacates the position from the date.
export function planHolderChange(
    records: readonly HolderChainRecord[],
    administratorId: string | null,
    from: string,
    today: string,
): HolderChangePlan {
    assertIsoDay(from, 'date');
    const latest = [...records].sort((a, b) => a.validFrom.localeCompare(b.validFrom)).pop();
    const open = latest && latest.validTo === null ? latest : null;
    if (from < today) throw new TerritoryRefusalError('positionDateInvalid');
    if (latest && from < latest.validFrom) throw new TerritoryRefusalError('positionDateInvalid');
    if (latest && latest.validTo !== null && from < latest.validTo) {
        throw new TerritoryRefusalError('positionDateInvalid');
    }
    if (open && open.administratorId === administratorId) {
        throw new TerritoryRefusalError('positionHolderUnchanged');
    }
    if (administratorId === null && !open) throw new TerritoryRefusalError('positionNotHeld');
    const insert = administratorId === null ? null : { administratorId, validFrom: from };
    if (open && open.validFrom === from) {
        return { deleteId: open.id, closeId: null, closeAt: null, insert };
    }
    return { deleteId: null, closeId: open?.id ?? null, closeAt: open ? from : null, insert };
}
