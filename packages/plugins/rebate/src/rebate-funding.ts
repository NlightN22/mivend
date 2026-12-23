export interface FundingShares {
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
}

export type FundingIssue = 'FUNDING_INVALID';

const share = (value: number): boolean => Number.isFinite(value) && value >= 0 && value <= 100;

// Information only (owner 2026-12-23): who pays for the document. Each share is 0..100 and two stated shares make the whole.
export function fundingIssues(terms: FundingShares): FundingIssue[] {
    const own = terms.fundingOwnPercent ?? null;
    const supplier = terms.fundingSupplierPercent ?? null;
    if ((own !== null && !share(own)) || (supplier !== null && !share(supplier))) {
        return ['FUNDING_INVALID'];
    }
    return own !== null && supplier !== null && Math.abs(own + supplier - 100) > 1e-9
        ? ['FUNDING_INVALID']
        : [];
}
