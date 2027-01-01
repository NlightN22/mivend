import { findOverlap } from '../date-rules';
import type { TerritoryType } from '../types';

export interface DerivedMember {
    partnerId: number;
    territoryId: number;
    channelId: number;
    kind: TerritoryType;
    validFrom: string;
}

export interface ExistingMember {
    partnerId: number;
    territoryId: number;
    channelId: number;
    kind: TerritoryType;
    validFrom: string;
    validTo: string | null;
}

// One open primary member per partner across all channels; product members only per partner and territory.
function holding(row: DerivedMember, existing: readonly ExistingMember[]): ExistingMember[] {
    return existing.filter(m =>
        row.kind === 'product'
            ? m.partnerId === row.partnerId && m.territoryId === row.territoryId
            : m.partnerId === row.partnerId && m.kind === 'primary',
    );
}

// The existing member that keeps the row from starting on its day (or the given day when later), if any.
export function blockingMember(
    row: DerivedMember,
    existing: readonly ExistingMember[],
    day: string,
): ExistingMember | undefined {
    const next = { validFrom: row.validFrom > day ? row.validFrom : day, validTo: null };
    return findOverlap(holding(row, existing), next);
}

export const overlapsExisting = (
    row: DerivedMember,
    existing: readonly ExistingMember[],
    day: string,
): boolean => blockingMember(row, existing, day) !== undefined;
