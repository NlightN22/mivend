import { MAX_EFFECTIVE_PRODUCTS, MAX_PAIRS_PER_TERRITORY } from './product-limits';

export const VIOLATION_TYPES = ['overlap', 'lost', 'over_limit', 'gain'] as const;
export type ViolationType = (typeof VIOLATION_TYPES)[number];
export type ViolationStatus = 'open' | 'resolved';

export interface ViolationFinding {
    type: ViolationType;
    territoryId: number;
    otherTerritoryId: number | null;
    counterpartyId: number | null;
    productCount: number;
}

export interface DriftMeasure {
    lostProducts: number;
    // Products the rules give from the next plan period that the saved range misses.
    gainedProducts: number;
    // Counted up to the limit plus one.
    freshProducts: number;
    freshPairs: number;
    overlaps: ReadonlyArray<{
        otherTerritoryId: number;
        counterpartyId: number;
        productCount: number;
    }>;
}

export const dedupeKey = (
    finding: Pick<ViolationFinding, 'type' | 'territoryId' | 'otherTerritoryId'>,
): string =>
    finding.type === 'overlap'
        ? `overlap:${finding.territoryId}:${finding.otherTerritoryId}`
        : `${finding.type}:${finding.territoryId}`;

// Over a limit the fresh set cannot be evaluated for overlaps, so only the limit is reported then.
export function classifyDrift(territoryId: number, drift: DriftMeasure): ViolationFinding[] {
    const found: ViolationFinding[] = [];
    if (drift.lostProducts > 0) {
        found.push({
            type: 'lost',
            territoryId,
            otherTerritoryId: null,
            counterpartyId: null,
            productCount: drift.lostProducts,
        });
    }
    if (
        drift.freshProducts > MAX_EFFECTIVE_PRODUCTS ||
        drift.freshPairs > MAX_PAIRS_PER_TERRITORY
    ) {
        found.push({
            type: 'over_limit',
            territoryId,
            otherTerritoryId: null,
            counterpartyId: null,
            productCount: drift.freshProducts,
        });
        return found;
    }
    if (drift.gainedProducts > 0) {
        found.push({
            type: 'gain',
            territoryId,
            otherTerritoryId: null,
            counterpartyId: null,
            productCount: drift.gainedProducts,
        });
    }
    for (const overlap of drift.overlaps) {
        found.push({
            type: 'overlap',
            territoryId,
            otherTerritoryId: overlap.otherTerritoryId,
            counterpartyId: overlap.counterpartyId,
            productCount: overlap.productCount,
        });
    }
    return found;
}
