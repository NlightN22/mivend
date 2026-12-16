export interface SweepLimits {
    maxLinks: number;
    maxPartners: number;
}

export interface HeldPartner {
    partnerId: number;
    partnerNumber: string;
    counterpartyIds: number[];
    reasons: string[];
}

export interface StopInput {
    links: number;
    partners: number;
    activeLinkCounterparties: number[];
}

export interface PageResult {
    nextCursor: number | null;
}

export function ceilingStop(
    counts: { links: number; partners: number },
    limits: SweepLimits,
): string | null {
    if (counts.links > limits.maxLinks)
        return `ceiling: ${counts.links} links exceed --max-links ${limits.maxLinks}`;
    if (counts.partners > limits.maxPartners)
        return `ceiling: ${counts.partners} partners exceed --max-partners ${limits.maxPartners}`;
    return null;
}

// Whole-run stops only: a partner with something attached is held, not a stop. Ceilings run first so the guard stays bounded.
export function stopReason(input: StopInput, limits: SweepLimits): string | null {
    if (input.activeLinkCounterparties.length > 0)
        return `active-counterparty-in-close-list: ${input.activeLinkCounterparties.slice(0, 10).join(',')}`;
    return ceilingStop(input, limits);
}

export function sweepExitCode(report: { stopped: false | string; held: unknown[] }): number {
    return report.stopped || report.held.length > 0 ? 3 : 0;
}

export function heldSummary(held: HeldPartner[]): string {
    const ids = held.map(h => `${h.partnerNumber}(${h.reasons.join('+')})`).join(', ');
    return `${held.length} partner(s) held, nothing written for them: ${ids}`;
}

export async function collectPages<R extends PageResult>(
    fetchPage: (cursor: number | undefined) => Promise<R>,
): Promise<R[]> {
    const pages: R[] = [];
    let cursor: number | undefined;
    for (;;) {
        const page = await fetchPage(cursor);
        pages.push(page);
        if (page.nextCursor === null) return pages;
        if (cursor !== undefined && page.nextCursor <= cursor)
            throw new Error(`Sweep cursor did not advance past ${cursor}`);
        cursor = page.nextCursor;
    }
}
