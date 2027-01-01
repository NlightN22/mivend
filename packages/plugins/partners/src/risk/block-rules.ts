export const BLOCK_LEVELS = ['manager', 'head', 'security'] as const;
export type BlockLevel = (typeof BLOCK_LEVELS)[number];

export const blockRank = (level: BlockLevel): number => BLOCK_LEVELS.indexOf(level);

export interface SetterFacts {
    hasSecurityRight: boolean;
    isOwner: boolean;
    // The setter's reporting team (subordinates at any depth, the setter included) contains the owner.
    ownerInTeam: boolean;
}

// The level is derived, never typed: security right, else owner, else a head above the owner.
export function deriveSetterLevel(facts: SetterFacts): BlockLevel | null {
    if (facts.hasSecurityRight) return 'security';
    if (facts.isOwner) return 'manager';
    return facts.ownerInTeam ? 'head' : null;
}

export interface BlockFacts {
    level: BlockLevel;
    setByAdministratorId: string;
}

export interface RemoverFacts {
    administratorId: string;
    level: BlockLevel | null;
    // The administrators of the remover's reporting team (the remover included).
    teamIds: ReadonlySet<string>;
}

// A higher level is never removed by a lower one; a peer outside the subtree is not removable.
export function canRemoveBlock(block: BlockFacts, remover: RemoverFacts): boolean {
    if (remover.level === null) return false;
    const own = block.setByAdministratorId === remover.administratorId;
    if (remover.level === 'security') return block.level !== 'security' || own;
    if (blockRank(block.level) > blockRank(remover.level)) return false;
    return own || (remover.level === 'head' && remover.teamIds.has(block.setByAdministratorId));
}
