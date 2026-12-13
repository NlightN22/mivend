export type ParitySide = 'both' | 'stored' | 'derived';

export type ParityReason =
    | 'no-partner'
    | 'partner-has-no-territory'
    | 'partner-in-other-territory'
    | 'kind-differs'
    | 'not-in-stored';

export interface ParityFacts {
    side: ParitySide;
    hasLink: boolean;
    partnerHasTerritory: boolean;
    kindDiffers: boolean;
}

// Why a stored counterparty member has no derived twin; null when both sides agree.
export function parityReason(facts: ParityFacts): ParityReason | null {
    if (facts.side === 'both') return null;
    if (facts.kindDiffers) return 'kind-differs';
    if (facts.side === 'derived') return 'not-in-stored';
    if (!facts.hasLink) return 'no-partner';
    return facts.partnerHasTerritory ? 'partner-in-other-territory' : 'partner-has-no-territory';
}
