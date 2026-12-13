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

export interface MemberSource extends DerivedMember {
    counterpartyId: number;
    linkFrom: string;
}

export interface ResolvedConflict {
    partnerId: number;
    channelId: number;
    chosenTerritoryId: number;
    movedCounterpartyCount: number;
}

export interface BackfillPlan {
    resolved: ResolvedConflict[];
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

const byFirst = (a: MemberSource, b: MemberSource): number =>
    a.linkFrom < b.linkFrom
        ? -1
        : a.linkFrom > b.linkFrom
          ? 1
          : a.counterpartyId - b.counterpartyId;

// Per partner and channel the primary territory is the one of the first counterparty (earliest link, then lowest id) with an open primary member there.
// Product members never conflict: one per partner and territory.
export function resolveMembers(rows: readonly MemberSource[]): {
    members: DerivedMember[];
    resolved: ResolvedConflict[];
} {
    const members = new Map<string, DerivedMember>();
    const primary = new Map<string, MemberSource[]>();
    for (const row of rows) {
        if (row.kind === 'primary') {
            const key = `${row.partnerId}:${row.channelId}`;
            primary.set(key, [...(primary.get(key) ?? []), row]);
            continue;
        }
        const key = `${row.partnerId}:${row.territoryId}:product`;
        const known = members.get(key);
        if (!known || row.validFrom < known.validFrom) members.set(key, toMember(row));
    }
    const resolved: ResolvedConflict[] = [];
    for (const [key, group] of primary) {
        const [first] = [...group].sort(byFirst);
        members.set(`${key}:primary`, toMember(first));
        const moved = new Set(
            group.filter(r => r.territoryId !== first.territoryId).map(r => r.counterpartyId),
        );
        if (moved.size > 0) {
            resolved.push({
                partnerId: first.partnerId,
                channelId: first.channelId,
                chosenTerritoryId: first.territoryId,
                movedCounterpartyCount: moved.size,
            });
        }
    }
    resolved.sort((a, b) => a.partnerId - b.partnerId || a.channelId - b.channelId);
    return { members: [...members.values()], resolved };
}

const toMember = (row: MemberSource): DerivedMember => ({
    partnerId: row.partnerId,
    territoryId: row.territoryId,
    channelId: row.channelId,
    kind: row.kind,
    validFrom: row.validFrom,
});

export function planBackfill(
    rows: readonly MemberSource[],
    existing: readonly ExistingMember[],
    day: string,
): BackfillPlan {
    const { members, resolved } = resolveMembers(rows);
    const toWrite: DerivedMember[] = [];
    let alreadyPresent = 0;
    for (const row of members) {
        if (overlapsExisting(row, existing, day)) alreadyPresent += 1;
        else toWrite.push({ ...row, validFrom: row.validFrom > day ? row.validFrom : day });
    }
    return { resolved, toWrite, alreadyPresent };
}
