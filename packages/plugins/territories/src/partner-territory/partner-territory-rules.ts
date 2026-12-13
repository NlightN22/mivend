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

export interface BackfillPlan {
    conflictPartnerIds: number[];
    toWrite: DerivedMember[];
    alreadyPresent: number;
}

// Primary members are unique per partner and channel; product members only per partner and territory.
export function overlapsExisting(
    row: DerivedMember,
    existing: readonly ExistingMember[],
    day: string,
): boolean {
    const next = { validFrom: row.validFrom > day ? row.validFrom : day, validTo: null };
    const same = existing.filter(m =>
        row.kind === 'product'
            ? m.partnerId === row.partnerId && m.territoryId === row.territoryId
            : m.partnerId === row.partnerId &&
              m.channelId === row.channelId &&
              m.kind === 'primary',
    );
    return findOverlap(same, next) !== undefined;
}

// A partner whose counterparties sit in different primary territories of one channel is a conflict: none of its rows is written.
export function conflictPartners(rows: readonly DerivedMember[]): number[] {
    const seen = new Map<string, Set<number>>();
    for (const row of rows) {
        if (row.kind !== 'primary') continue;
        const key = `${row.partnerId}:${row.channelId}`;
        seen.set(key, (seen.get(key) ?? new Set()).add(row.territoryId));
    }
    const partners = new Set<number>();
    for (const [key, territories] of seen) {
        if (territories.size > 1) partners.add(Number(key.split(':')[0]));
    }
    return [...partners].sort((a, b) => a - b);
}

export function planBackfill(
    rows: readonly DerivedMember[],
    existing: readonly ExistingMember[],
    day: string,
): BackfillPlan {
    const conflictPartnerIds = conflictPartners(rows);
    const skipped = new Set(conflictPartnerIds);
    const toWrite: DerivedMember[] = [];
    let alreadyPresent = 0;
    for (const row of rows) {
        if (skipped.has(row.partnerId)) continue;
        if (overlapsExisting(row, existing, day)) alreadyPresent += 1;
        else toWrite.push({ ...row, validFrom: row.validFrom > day ? row.validFrom : day });
    }
    return { conflictPartnerIds, toWrite, alreadyPresent };
}
