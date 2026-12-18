export interface DistributionSize {
    // Sum of the planned partner counts over all territory x brand lines.
    positions: number;
    territoryCount: number;
    brandCount: number;
}

export interface DistributionBody {
    planKind: 'distribution';
    composition: { territoryCount: number; brandCount: number };
    totals: Array<{ metric: string; amount: string }>;
}

export const distributionBody = (size: DistributionSize): DistributionBody => ({
    planKind: 'distribution',
    composition: { territoryCount: size.territoryCount, brandCount: size.brandCount },
    totals: [{ metric: 'distribution-positions', amount: String(size.positions) }],
});
