import type { DerivedMember, ExistingMember } from './partner-territory-rules';

export interface MergePlan {
    toAdd: DerivedMember[];
    conflicts: Array<{ channelId: number; sourceTerritoryId: number; targetTerritoryId: number }>;
}

const sameSlot = (a: ExistingMember, b: ExistingMember): boolean =>
    a.kind === 'product'
        ? b.kind === 'product' && a.territoryId === b.territoryId
        : b.kind === 'primary' && a.channelId === b.channelId;

// Source members the target does not hold yet move over from the day; two primary members of one channel in
// different territories are a conflict nobody resolves silently.
export function planMerge(
    source: readonly ExistingMember[],
    target: readonly ExistingMember[],
    targetPartnerId: number,
    day: string,
): MergePlan {
    const plan: MergePlan = { toAdd: [], conflicts: [] };
    for (const member of source) {
        const held = target.find(t => sameSlot(member, t));
        if (!held) {
            plan.toAdd.push({
                partnerId: targetPartnerId,
                territoryId: member.territoryId,
                channelId: member.channelId,
                kind: member.kind,
                validFrom: member.validFrom > day ? member.validFrom : day,
            });
        } else if (member.kind === 'primary' && held.territoryId !== member.territoryId) {
            plan.conflicts.push({
                channelId: member.channelId,
                sourceTerritoryId: member.territoryId,
                targetTerritoryId: held.territoryId,
            });
        }
    }
    return plan;
}

// A split copies every current source member to the new partner from the day.
export function planSplit(
    source: readonly ExistingMember[],
    newPartnerId: number,
    day: string,
): DerivedMember[] {
    return source.map(member => ({
        partnerId: newPartnerId,
        territoryId: member.territoryId,
        channelId: member.channelId,
        kind: member.kind,
        validFrom: member.validFrom > day ? member.validFrom : day,
    }));
}
