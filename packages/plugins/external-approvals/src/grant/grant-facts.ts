import { cappedIds, clampScopeSize, minorUnitsOf } from '../approver-facts';

export interface GrantApproverFacts {
    // Minor units; null when the economics cannot be read, never zero for that.
    concessionEstimate: number | null;
    brandIds: string[];
    categoryIds: string[];
    scopeSize: number;
    // Set for special terms: the route follows it (none | own | customer-signed).
    commitmentLevel?: string | null;
}

export function grantFactsBlock(facts: GrantApproverFacts): GrantApproverFacts {
    return {
        concessionEstimate:
            facts.concessionEstimate !== null && facts.concessionEstimate >= 0
                ? Math.round(facts.concessionEstimate)
                : null,
        brandIds: cappedIds(facts.brandIds),
        categoryIds: cappedIds(facts.categoryIds),
        scopeSize: clampScopeSize(facts.scopeSize),
        ...(facts.commitmentLevel && { commitmentLevel: facts.commitmentLevel }),
    };
}

interface EconomicsLines {
    available: boolean;
    lines: Array<{ currency: string; cost: string }>;
}

// Only the channel currency is summed; a figure in another currency alone cannot be added, so it stays unknown.
export function concessionOf(economics: EconomicsLines | null, currency: string): number | null {
    if (!economics?.available) return null;
    if (economics.lines.length === 0) return 0;
    const own = economics.lines.filter(l => l.currency === currency);
    if (own.length === 0) return null;
    const amounts = own.map(l => minorUnitsOf(l.cost));
    return amounts.some(a => a === null)
        ? null
        : (amounts as number[]).reduce((sum, a) => sum + a, 0);
}
